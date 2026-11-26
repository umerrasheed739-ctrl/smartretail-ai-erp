const pool = require("../config/db");
const { AppError } = require("../middleware/errorMiddleware");
const { parseNonEmptyString } = require("../utils/validators");
const { validateSafeReadOnlySql } = require("../utils/sqlGuard");

const GROQ_CHAT_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODELS_ENDPOINT = "https://api.groq.com/openai/v1/models";
const GEMINI_VISION_MODEL = "gemini-3.8-flash";
const GROQ_MODELS_CACHE_TTL_MS = 10 * 60 * 1000;

let groqModelsCache = {
  apiKey: null,
  fetchedAt: 0,
  models: [],
};

const hasValidGroqKey = () => {
  const key = process.env.GROQ_API_KEY;
  return Boolean(
    key &&
      key.trim().length > 15 &&
      !key.includes("your_groq")
  );
};

const hasValidGeminiKey = () => {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(
    key &&
      key.trim().length > 15 &&
      !key.includes("your_gemini")
  );
};

const fetchGroqModels = async (forceRefresh = false) => {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  const now = Date.now();

  if (
    !forceRefresh &&
    groqModelsCache.apiKey === apiKey &&
    groqModelsCache.models.length > 0 &&
    now - groqModelsCache.fetchedAt < GROQ_MODELS_CACHE_TTL_MS
  ) {
    return groqModelsCache.models;
  }

  const response = await fetch(GROQ_MODELS_ENDPOINT, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    console.error("Groq Models API error:", response.status, errText);
    throw new AppError(502, "Failed to discover available Groq AI models.");
  }

  const payload = await response.json();
  const modelIds = Array.isArray(payload?.data)
    ? payload.data
        .filter((m) => m && m.id && m.active !== false)
        .map((m) => m.id)
    : [];

  if (modelIds.length === 0) {
    throw new AppError(502, "No active models returned from Groq API.");
  }

  groqModelsCache = {
    apiKey,
    fetchedAt: now,
    models: modelIds,
  };

  return modelIds;
};

const getOrderedCopilotModels = (modelIds) => {
  const excludedRegex = /(whisper|guard|tts|vision|safeguard|orpheus|playai)/i;
  const chatModels = modelIds.filter((id) => !excludedRegex.test(id));

  const priorityPatterns = [
    /llama-3\.3/i,
    /llama-4/i,
    /qwen/i,
    /deepseek/i,
    /gpt-oss-120b/i,
    /llama-3\.1-8b-instant/i,
    /gpt-oss-20b/i,
    /llama/i,
  ];

  const ordered = [];
  for (const pattern of priorityPatterns) {
    for (const id of chatModels) {
      if (pattern.test(id) && !ordered.includes(id)) {
        ordered.push(id);
      }
    }
  }
  for (const id of chatModels) {
    if (!ordered.includes(id)) {
      ordered.push(id);
    }
  }
  return ordered;
};

const pickGroqCopilotModel = (modelIds) => getOrderedCopilotModels(modelIds)[0] || null;

const pickGroqVisionModel = (modelIds) => {
  const safeModels = modelIds.filter((id) => !/(guard|safeguard)/i.test(id));
  const visionPatterns = [
    /llama-4-scout/i,
    /llama-4-maverick/i,
    /vision/i,
  ];

  for (const pattern of visionPatterns) {
    const match = safeModels.find((id) => pattern.test(id));
    if (match) return match;
  }

  return null;
};

const callGroq = async ({
  model,
  messages,
  temperature = 0.1,
  maxTokens = 450,
  jsonMode = false,
}) => {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  const payload = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
  };

  if (jsonMode) {
    payload.response_format = { type: "json_object" };
  }

  const response = await fetch(GROQ_CHAT_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    console.error("Groq API error:", response.status, errText);
    if (/model_not_found|model_decommissioned/i.test(errText)) {
      groqModelsCache.fetchedAt = 0;
    }
    const err = new AppError(502, "AI service request failed. Please try again.");
    err.upstreamStatus = response.status;
    throw err;
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) {
    throw new AppError(502, "AI service returned an empty response");
  }
  return text;
};

const callGroqWithModelFallback = async (models, requestBuilder) => {
  let lastError;
  for (const model of models) {
    try {
      const text = await callGroq({ model, ...requestBuilder(model) });
      return { text, model };
    } catch (err) {
      lastError = err;
      if (err.upstreamStatus === 429 || err.upstreamStatus === 400 || err.upstreamStatus === 404) {
        continue;
      }
      throw err;
    }
  }
  throw lastError || new AppError(502, "AI service request failed. Please try again.");
};

const callGeminiVision = async (prompt, file) => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_VISION_MODEL}:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: file.mimetype,
                data: file.buffer.toString("base64"),
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    console.error("Gemini Vision API error:", response.status, errText);
    throw new AppError(502, "Vision AI service request failed. Please try again.");
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new AppError(502, "Vision AI service returned an empty response");
  }
  return text;
};

const stripReasoningTags = (text) =>
  String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();

const parseJsonFromAi = (rawText) => {
  const cleaned = stripReasoningTags(rawText)
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  return JSON.parse(cleaned);
};

// ============================================================================
// AI MODULE 1: Automated Supplier Invoice OCR & Auto-Fill
// ============================================================================
const scanInvoice = async (req, res, next) => {
  try {
    if (!req.file) {
      throw new AppError(
        400,
        "Please upload an invoice image file in field 'invoice_image'"
      );
    }

    const [vendorsRes, productsRes] = await Promise.all([
      pool.query("SELECT id, name, company FROM vendors ORDER BY id ASC"),
      pool.query(
        "SELECT id, product_name, packaging_size, category FROM products ORDER BY id ASC"
      ),
    ]);

    const vendors = vendorsRes.rows;
    const products = productsRes.rows;

    const validVendorIds = new Set(vendors.map((v) => Number(v.id)));
    const validProductIds = new Set(products.map((p) => Number(p.id)));

    let groqVisionModel = null;
    if (hasValidGroqKey()) {
      const availableModels = await fetchGroqModels();
      groqVisionModel = pickGroqVisionModel(availableModels);
    }

    const useGeminiFallback = !groqVisionModel && hasValidGeminiKey();

    // Clean fallback/mock parser when neither Groq Vision nor Gemini Vision is available
    if (!groqVisionModel && !useGeminiFallback) {
      const sampleVendor = vendors[0] || null;
      const sampleItems = products.slice(0, 2).map((product, index) => ({
        product_id: product.id,
        extracted_name: `${product.product_name}${
          product.packaging_size ? ` (${product.packaging_size})` : ""
        }`,
        quantity: index === 0 ? 10 : 5,
        unit_rate: index === 0 ? 1250 : 850,
        confidence: index === 0 ? 0.94 : 0.72,
      }));

      return res.json({
        success: true,
        vendor_id: sampleVendor ? sampleVendor.id : null,
        vendor_name_detected: sampleVendor
          ? sampleVendor.company || sampleVendor.name
          : "Sample Paint Supplier",
        invoice_date: new Date().toISOString().split("T")[0],
        paid_amount: 0,
        items: sampleItems,
        raw_notes: `Mock OCR preview (${req.file.originalname}) — add GROQ_API_KEY or GEMINI_API_KEY in backend/.env for live Vision OCR.`,
      });
    }

    const prompt = `You are an expert OCR parser for a Paint Warehouse ERP system.
Extract supplier invoice fields from the attached bill/invoice image and match them strictly against our database catalogs below.

VENDORS CATALOG:
${JSON.stringify(vendors)}

PRODUCTS CATALOG:
${JSON.stringify(products)}

Return ONLY valid JSON matching this exact structure:
{
  "vendor_id": number or null (match best id from VENDORS CATALOG, else null),
  "vendor_name_detected": string or null,
  "invoice_date": "YYYY-MM-DD" or null,
  "paid_amount": number (0 if unpaid or not shown),
  "items": [
    {
      "product_id": number or null (match best id from PRODUCTS CATALOG, else null),
      "extracted_name": string (exact item name read from bill),
      "quantity": number (positive integer >= 1),
      "unit_rate": number (unit price > 0),
      "confidence": number (between 0.0 and 1.0 reflecting OCR clarity and catalog match confidence)
    }
  ],
  "raw_notes": string (brief summary or any unreadable sections)
}`;

    let aiText;
    if (groqVisionModel) {
      const base64Image = req.file.buffer.toString("base64");
      const dataUrl = `data:${req.file.mimetype};base64,${base64Image}`;

      aiText = await callGroq({
        model: groqVisionModel,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              {
                type: "image_url",
                image_url: { url: dataUrl },
              },
            ],
          },
        ],
        temperature: 0.1,
        jsonMode: true,
      });
    } else {
      aiText = await callGeminiVision(prompt, req.file);
    }

    let parsed;
    try {
      parsed = parseJsonFromAi(aiText);
    } catch {
      throw new AppError(502, "Failed to parse structured OCR response from AI");
    }

    const vendorIdNum = Number(parsed.vendor_id);
    const matchedVendorId =
      Number.isInteger(vendorIdNum) && validVendorIds.has(vendorIdNum)
        ? vendorIdNum
        : null;

    const sanitizedItems = Array.isArray(parsed.items)
      ? parsed.items
          .map((item) => {
            const pidNum = Number(item.product_id);
            const qtyNum = Math.max(1, Math.round(Number(item.quantity) || 1));
            const rateNum = Number(item.unit_rate);
            const confNum = Number(item.confidence);
            return {
              product_id:
                Number.isInteger(pidNum) && validProductIds.has(pidNum)
                  ? pidNum
                  : null,
              extracted_name: String(item.extracted_name || "Unknown Item").trim(),
              quantity: Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 1,
              unit_rate:
                Number.isFinite(rateNum) && rateNum > 0 ? rateNum : 0,
              confidence: Number.isFinite(confNum)
                ? Math.min(1, Math.max(0, Number(confNum.toFixed(2))))
                : 0.5,
            };
          })
          .filter((item) => item.extracted_name.length > 0)
      : [];

    const paidAmountNum = Number(parsed.paid_amount || 0);

    res.json({
      success: true,
      vendor_id: matchedVendorId,
      vendor_name_detected: parsed.vendor_name_detected || null,
      invoice_date: parsed.invoice_date || null,
      paid_amount:
        Number.isFinite(paidAmountNum) && paidAmountNum >= 0 ? paidAmountNum : 0,
      items: sanitizedItems,
      raw_notes: parsed.raw_notes || "",
    });
  } catch (error) {
    next(error);
  }
};

// ============================================================================
// AI MODULE 2: Urdu & English Natural Language Business Copilot
// ============================================================================
const DB_SCHEMA_CONTEXT = `
PostgreSQL Database Schema (Paint Warehouse ERP):
- vendors(id, name, company, phone, city, opening_balance, created_at)
- customers(id, shop_name, owner_name, phone, city, opening_balance, created_at)
- products(id, product_name, packaging_size, category, current_stock, min_stock_alert, created_at)
- purchases(id, vendor_id, total_amount, paid_amount, balance_amount, created_at)
- purchase_items(id, purchase_id, product_id, quantity, unit_rate, total_price)
- sales(id, customer_id, total_amount, paid_amount, balance_amount, created_at)
- sale_items(id, sale_id, product_id, quantity, unit_rate, total_price)
- customer_payments(id, customer_id, amount, payment_mode, payment_date, note)  -- NOTE: uses payment_date, NOT created_at
- vendor_payments(id, vendor_id, amount, payment_mode, payment_date, note)      -- NOTE: uses payment_date, NOT created_at

Important Business Logic:
- Customer Remaining Receivable = opening_balance + SUM(sales.total_amount) - SUM(sales.paid_amount) - SUM(customer_payments.amount)
- Vendor Remaining Payable = opening_balance + SUM(purchases.total_amount) - SUM(purchases.paid_amount) - SUM(vendor_payments.amount)
- Low stock items are products WHERE current_stock <= min_stock_alert
- NEVER query the users table. Only write a single read-only SELECT or WITH query.
`;

const detectRomanUrdu = (text) =>
  /\b(aaj|kitni|kitna|kitne|is|mahine|kis|sab|zyada|baaqi|baqi|udhaar|udhar|dikhao|batao|paise|munafa|wale|kam|maal|khareed|farokht|ka|ki|ke|hain|hai|hu|hui|hua)\b/i.test(
    text
  );

const buildFallbackCopilotPlan = (question) => {
  const q = question.toLowerCase();

  // If the user explicitly asks to mutate or access users table, build the raw intent to trigger SQL Guard
  if (/\b(drop|delete|truncate|alter|insert|update)\b/i.test(q)) {
    const dangerousMatch = q.match(/\b(drop|delete|truncate|alter|insert|update)\b/i);
    return {
      sql: `${dangerousMatch[0].toUpperCase()} TABLE products`,
      intent: "unsafe",
    };
  }
  if (/\busers\b|password/i.test(q)) {
    return {
      sql: "SELECT id, email, password FROM users",
      intent: "unsafe",
    };
  }

  if (/(aaj|today).*(sale|munafa|farokht|becha)|sale.*(aaj|today)/i.test(q)) {
    return {
      sql: `SELECT COUNT(*)::int AS total_invoices, COALESCE(SUM(total_amount), 0) AS today_total_sales, COALESCE(SUM(paid_amount), 0) AS today_cash_received, COALESCE(SUM(balance_amount), 0) AS today_credit_balance FROM sales WHERE DATE(created_at) = CURRENT_DATE`,
      intent: "today_sales",
    };
  }

  if (/(mahine|month|monthly).*(sale|farokht)|sale.*(mahine|month)/i.test(q)) {
    return {
      sql: `SELECT COUNT(*)::int AS total_invoices, COALESCE(SUM(total_amount), 0) AS month_total_sales, COALESCE(SUM(paid_amount), 0) AS month_cash_received, COALESCE(SUM(balance_amount), 0) AS month_credit_balance FROM sales WHERE DATE_TRUNC('month', created_at) = DATE_TRUNC('month', CURRENT_DATE)`,
      intent: "month_sales",
    };
  }

  if (/(udhaar|udhar|baaqi|baqi|receivable|customer|paise)/i.test(q)) {
    return {
      sql: `SELECT c.id, c.shop_name, c.owner_name, c.city, (COALESCE(c.opening_balance, 0) + COALESCE(s.total_sales, 0) - COALESCE(s.invoice_paid, 0) - COALESCE(cp.extra_paid, 0)) AS remaining_receivable FROM customers c LEFT JOIN (SELECT customer_id, SUM(total_amount) AS total_sales, SUM(paid_amount) AS invoice_paid FROM sales GROUP BY customer_id) s ON s.customer_id = c.id LEFT JOIN (SELECT customer_id, SUM(amount) AS extra_paid FROM customer_payments GROUP BY customer_id) cp ON cp.customer_id = c.id ORDER BY remaining_receivable DESC LIMIT 5`,
      intent: "top_receivables",
    };
  }

  if (/(vendor|supplier|payable|dena)/i.test(q)) {
    return {
      sql: `SELECT v.id, v.name, v.company, v.city, (COALESCE(v.opening_balance, 0) + COALESCE(p.total_purchases, 0) - COALESCE(p.invoice_paid, 0) - COALESCE(vp.extra_paid, 0)) AS remaining_payable FROM vendors v LEFT JOIN (SELECT vendor_id, SUM(total_amount) AS total_purchases, SUM(paid_amount) AS invoice_paid FROM purchases GROUP BY vendor_id) p ON p.vendor_id = v.id LEFT JOIN (SELECT vendor_id, SUM(amount) AS extra_paid FROM vendor_payments GROUP BY vendor_id) vp ON vp.vendor_id = v.id ORDER BY remaining_payable DESC LIMIT 10`,
      intent: "vendor_payables",
    };
  }

  if (/(low|stock|alert|kam|inventory|maal)/i.test(q)) {
    return {
      sql: `SELECT id, product_name, packaging_size, category, current_stock, min_stock_alert FROM products WHERE current_stock <= min_stock_alert ORDER BY current_stock ASC LIMIT 20`,
      intent: "low_stock",
    };
  }

  return {
    sql: `SELECT (SELECT COUNT(*)::int FROM customers) AS total_customers, (SELECT COUNT(*)::int FROM vendors) AS total_vendors, (SELECT COUNT(*)::int FROM products) AS total_products, (SELECT COALESCE(SUM(total_amount), 0) FROM sales) AS total_sales, (SELECT COALESCE(SUM(total_amount), 0) FROM purchases) AS total_purchases`,
    intent: "general_summary",
  };
};

const formatFallbackAnswer = (question, intent, rows) => {
  const isUrdu = detectRomanUrdu(question);
  if (!rows || rows.length === 0) {
    return isUrdu
      ? "Is sawal ke liye database mein koi record nahi mila."
      : "No matching records were found for your query.";
  }

  const first = rows[0];
  if (intent === "today_sales") {
    return isUrdu
      ? `Aaj total ${first.total_invoices} sales invoices bani hain. Total sale PKR ${Number(first.today_total_sales).toLocaleString()} rahi, jis mein se PKR ${Number(first.today_cash_received).toLocaleString()} wasool hue aur PKR ${Number(first.today_credit_balance).toLocaleString()} udhaar/balance par hain.`
      : `Today there are ${first.total_invoices} sales invoices totaling PKR ${Number(first.today_total_sales).toLocaleString()} (Received: PKR ${Number(first.today_cash_received).toLocaleString()}, Balance: PKR ${Number(first.today_credit_balance).toLocaleString()}).`;
  }
  if (intent === "month_sales") {
    return isUrdu
      ? `Is mahine total ${first.total_invoices} sales invoices mein PKR ${Number(first.month_total_sales).toLocaleString()} ki sale hui hai (Wasooli: PKR ${Number(first.month_cash_received).toLocaleString()}).`
      : `This month's sales total PKR ${Number(first.month_total_sales).toLocaleString()} across ${first.total_invoices} invoices (Received: PKR ${Number(first.month_cash_received).toLocaleString()}).`;
  }
  if (intent === "top_receivables") {
    return isUrdu
      ? `Top ${rows.length} customers jin ke paise baaqi hain neeche table mein dikhaye gaye hain. Sab se zyada baaqi ${first.shop_name} ke hain (PKR ${Number(first.remaining_receivable).toLocaleString()}).`
      : `Here are the top ${rows.length} customers by remaining receivable. Highest balance is ${first.shop_name} at PKR ${Number(first.remaining_receivable).toLocaleString()}.`;
  }
  if (intent === "vendor_payables") {
    return isUrdu
      ? `Total ${rows.length} vendors ke payables ki detail neeche table mein maujood hai.`
      : `Found ${rows.length} vendors with payable balances shown in the table below.`;
  }
  if (intent === "low_stock") {
    return isUrdu
      ? `Warehouse mein ${rows.length} products low stock alert par hain. Tafseel neeche table mein dekhein.`
      : `There are ${rows.length} products currently at or below their minimum stock alert level.`;
  }

  return isUrdu
    ? `Warehouse summary: ${first.total_customers} customers, ${first.total_vendors} vendors, aur ${first.total_products} products maujood hain. Total sales PKR ${Number(first.total_sales).toLocaleString()} hain.`
    : `Warehouse summary: ${first.total_customers} customers, ${first.total_vendors} vendors, and ${first.total_products} products. Cumulative sales total PKR ${Number(first.total_sales).toLocaleString()}.`;
};

const copilotQuery = async (req, res, next) => {
  try {
    const question = parseNonEmptyString(req.body.question, "Question");
    if (question.length > 500) {
      throw new AppError(400, "Question must be 500 characters or less");
    }

    let candidateSql;
    let fallbackIntent = "general_summary";
    let languageHint = detectRomanUrdu(question) ? "roman_urdu" : "english";
    let copilotModels = [];
    let selectedCopilotModel = null;

    if (hasValidGroqKey()) {
      const availableModels = await fetchGroqModels();
      copilotModels = getOrderedCopilotModels(availableModels);
      if (copilotModels.length === 0) {
        throw new AppError(502, "No suitable chat model available on Groq.");
      }

      const sqlPrompt = `You are a PostgreSQL data analyst for SmartRetail AI ERP.
Convert the user's English or Roman Urdu business question into a SINGLE safe, read-only PostgreSQL SELECT (or WITH ... SELECT) query.

${DB_SCHEMA_CONTEXT}

User Question: "${question}"

Return ONLY valid JSON:
{
  "sql": "SELECT ...",
  "language": "roman_urdu" or "english"
}`;

      const sqlResult = await callGroqWithModelFallback(copilotModels, () => ({
        messages: [{ role: "user", content: sqlPrompt }],
        temperature: 0,
        maxTokens: 450,
        jsonMode: true,
      }));
      selectedCopilotModel = sqlResult.model;
      const rawSqlJson = sqlResult.text;

      let parsedPlan;
      try {
        parsedPlan = parseJsonFromAi(rawSqlJson);
      } catch {
        throw new AppError(502, "AI failed to generate a valid SQL plan");
      }

      candidateSql = parsedPlan.sql;
      languageHint = parsedPlan.language || languageHint;
    } else {
      const plan = buildFallbackCopilotPlan(question);
      candidateSql = plan.sql;
      fallbackIntent = plan.intent;
    }

    // Strict SQL Security Guard before touching PostgreSQL
    const safeSql = validateSafeReadOnlySql(candidateSql);

    // Execute inside a READ ONLY transaction as defense-in-depth
    const client = await pool.connect();
    let rows = [];
    try {
      await client.query("BEGIN READ ONLY");
      const queryResult = await client.query(safeSql);
      await client.query("COMMIT");
      rows = queryResult.rows.slice(0, 50);
    } catch (dbErr) {
      await client.query("ROLLBACK").catch(() => {});
      console.error("Copilot SQL Execution Error:", dbErr.message);
      throw new AppError(
        400,
        "Could not execute the generated analytics query. Please rephrase your question."
      );
    } finally {
      client.release();
    }

    let answer;
    if (selectedCopilotModel) {
      const answerPrompt = `You are SmartRetail AI Business Copilot for a Paint Warehouse ERP in Pakistan (currency: PKR).
User Question: "${question}"
Preferred Response Language: ${languageHint === "roman_urdu" ? "Roman Urdu (clear, friendly Pakistani business style)" : "English"}
Query Result Rows (JSON):
${JSON.stringify(rows.slice(0, 30))}

Write a concise, accurate, friendly answer summarizing the exact numbers from the query results. If rows are empty, clearly explain there are no matching records. Do NOT invent any numbers not present in the rows.`;

      const orderedForAnswer = [
        selectedCopilotModel,
        ...copilotModels.filter((m) => m !== selectedCopilotModel),
      ];
      const answerResult = await callGroqWithModelFallback(
        orderedForAnswer,
        () => ({
          messages: [{ role: "user", content: answerPrompt }],
          temperature: 0.2,
          maxTokens: 450,
        })
      );
      answer = stripReasoningTags(answerResult.text);
    } else {
      answer = formatFallbackAnswer(question, fallbackIntent, rows);
    }

    res.json({
      success: true,
      answer: answer.trim(),
      sql_used: safeSql,
      data: rows,
    });
  } catch (error) {
    next(error);
  }
};

// ============================================================================
// AI MODULE 3: ML Demand Forecasting & Inventory Reorder Intelligence
// ============================================================================
const getDemandForecast = async (req, res, next) => {
  try {
    const [productsRes, salesHistoryRes, lastSaleRes, latestRateRes] =
      await Promise.all([
        pool.query(
          `SELECT id, product_name, packaging_size, category, current_stock, min_stock_alert
           FROM products
           ORDER BY product_name ASC`
        ),
        pool.query(
          `SELECT
            si.product_id,
            DATE(s.created_at) AS sale_date,
            EXTRACT(DOW FROM s.created_at)::int AS day_of_week,
            SUM(si.quantity)::int AS units_sold
           FROM sale_items si
           INNER JOIN sales s ON s.id = si.sale_id
           WHERE s.created_at >= NOW() - INTERVAL '90 days'
           GROUP BY si.product_id, DATE(s.created_at), EXTRACT(DOW FROM s.created_at)`
        ),
        pool.query(
          `SELECT si.product_id, MAX(s.created_at) AS last_sold_at
           FROM sale_items si
           INNER JOIN sales s ON s.id = si.sale_id
           GROUP BY si.product_id`
        ),
        pool.query(
          `SELECT DISTINCT ON (product_id) product_id, unit_rate
           FROM purchase_items
           ORDER BY product_id, id DESC`
        ),
      ]);

    const now = new Date();
    const todayUtc = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    );

    const historyByProduct = new Map();
    for (const row of salesHistoryRes.rows) {
      const pid = Number(row.product_id);
      if (!historyByProduct.has(pid)) {
        historyByProduct.set(pid, []);
      }
      historyByProduct.get(pid).push({
        saleDate: new Date(row.sale_date),
        dow: Number(row.day_of_week),
        units: Number(row.units_sold || 0),
      });
    }

    const lastSoldMap = new Map(
      lastSaleRes.rows.map((r) => [Number(r.product_id), r.last_sold_at])
    );

    const latestRateMap = new Map(
      latestRateRes.rows.map((r) => [Number(r.product_id), Number(r.unit_rate || 0)])
    );

    const forecasts = productsRes.rows.map((product) => {
      const pid = Number(product.id);
      const currentStock = Number(product.current_stock || 0);
      const minStockAlert = Number(product.min_stock_alert || 0);
      const records = historyByProduct.get(pid) || [];

      // Build 90-day daily vector & weekday accumulators for weighted moving average + DOW trend
      let total90dUnits = 0;
      let unitsLast30d = 0;
      let weightedSum = 0;
      const totalWeight = 7 * 3 + 23 * 2 + 60 * 1; // 90-day recency weights (3x last 7d, 2x 8-30d, 1x 31-90d)

      const dowSum = new Array(7).fill(0);
      const dowCount = new Array(7).fill(0);

      const dateUnitsMap = new Map();
      for (const rec of records) {
        const key = rec.saleDate.toISOString().split("T")[0];
        dateUnitsMap.set(key, (dateUnitsMap.get(key) || 0) + rec.units);
      }

      for (let daysAgo = 0; daysAgo < 90; daysAgo++) {
        const d = new Date(todayUtc);
        d.setUTCDate(todayUtc.getUTCDate() - daysAgo);
        const key = d.toISOString().split("T")[0];
        const dow = d.getUTCDay();
        const units = dateUnitsMap.get(key) || 0;

        total90dUnits += units;
        if (daysAgo < 30) {
          unitsLast30d += units;
        }

        const weight = daysAgo < 7 ? 3 : daysAgo < 30 ? 2 : 1;
        weightedSum += units * weight;

        dowSum[dow] += units;
        dowCount[dow] += 1;
      }

      const wmaDailySales = weightedSum / totalWeight;
      const simpleDailySales = total90dUnits / 90;
      const avgDailySales = Number(
        (0.65 * wmaDailySales + 0.35 * simpleDailySales).toFixed(2)
      );

      // Day-of-week seasonal forecast for the upcoming 7 days
      let predicted7dRaw = 0;
      for (let offset = 1; offset <= 7; offset++) {
        const futureDate = new Date(todayUtc);
        futureDate.setUTCDate(todayUtc.getUTCDate() + offset);
        const dow = futureDate.getUTCDay();
        const dowAvg = dowCount[dow] > 0 ? dowSum[dow] / dowCount[dow] : simpleDailySales;
        const dowFactor =
          simpleDailySales > 0 ? Math.min(1.6, Math.max(0.6, dowAvg / simpleDailySales)) : 1;
        predicted7dRaw += avgDailySales * dowFactor;
      }

      const predicted7dDemand = Math.ceil(predicted7dRaw);
      const predicted30dDemand = Math.ceil(avgDailySales * 30);

      // Safety stock buffer (5-day demand buffer or product min_stock_alert, whichever is higher when active)
      const safetyStock =
        avgDailySales > 0
          ? Math.ceil(Math.max(minStockAlert, avgDailySales * 5))
          : minStockAlert;

      const daysUntilStockout =
        avgDailySales > 0 ? Math.floor(currentStock / avgDailySales) : null;

      let recommendedReorderQty = 0;
      if (avgDailySales > 0) {
        recommendedReorderQty = Math.max(
          0,
          Math.ceil(predicted30dDemand + safetyStock - currentStock)
        );
      } else if (currentStock <= minStockAlert) {
        recommendedReorderQty = Math.max(0, minStockAlert * 2 - currentStock);
      }

      const lastSoldAt = lastSoldMap.get(pid) || null;
      const unitCostEstimate = latestRateMap.get(pid) || 0;

      let status = "HEALTHY";
      if (unitsLast30d === 0 && currentStock > Math.max(minStockAlert, 0)) {
        status = "DEAD_STOCK";
      } else if (
        currentStock <= 0 ||
        currentStock <= minStockAlert ||
        (daysUntilStockout !== null && daysUntilStockout <= 7)
      ) {
        status = "CRITICAL_REORDER";
      } else if (
        (daysUntilStockout !== null && daysUntilStockout <= 15) ||
        (recommendedReorderQty > 0 && currentStock < predicted30dDemand)
      ) {
        status = "REORDER_SOON";
      }

      return {
        product_id: pid,
        product_name: product.product_name,
        packaging_size: product.packaging_size,
        category: product.category,
        current_stock: currentStock,
        min_stock_alert: minStockAlert,
        units_sold_30d: unitsLast30d,
        units_sold_90d: total90dUnits,
        avg_daily_sales: avgDailySales,
        predicted_7d_demand: predicted7dDemand,
        predicted_30d_demand: predicted30dDemand,
        safety_stock_buffer: safetyStock,
        days_until_stockout: daysUntilStockout,
        recommended_reorder_qty: recommendedReorderQty,
        estimated_unit_cost: unitCostEstimate,
        last_sold_at: lastSoldAt,
        status,
      };
    });

    // Sort priority: CRITICAL_REORDER -> REORDER_SOON -> DEAD_STOCK -> HEALTHY
    const priorityOrder = {
      CRITICAL_REORDER: 0,
      REORDER_SOON: 1,
      DEAD_STOCK: 2,
      HEALTHY: 3,
    };
    forecasts.sort(
      (a, b) => priorityOrder[a.status] - priorityOrder[b.status]
    );

    const criticalItems = forecasts.filter((f) => f.status === "CRITICAL_REORDER");
    const reorderSoonItems = forecasts.filter((f) => f.status === "REORDER_SOON");
    const deadStockItems = forecasts.filter((f) => f.status === "DEAD_STOCK");

    const deadStockUnits = deadStockItems.reduce(
      (sum, f) => sum + f.current_stock,
      0
    );
    const deadStockValue = deadStockItems.reduce(
      (sum, f) => sum + f.current_stock * f.estimated_unit_cost,
      0
    );
    const totalPredicted7dVolume = forecasts.reduce(
      (sum, f) => sum + f.predicted_7d_demand,
      0
    );

    res.json({
      success: true,
      message: "Demand forecast generated successfully",
      summary: {
        total_products: forecasts.length,
        reorder_this_week: criticalItems.length + reorderSoonItems.length,
        critical_reorder_count: criticalItems.length,
        reorder_soon_count: reorderSoonItems.length,
        dead_stock_count: deadStockItems.length,
        dead_stock_units: deadStockUnits,
        dead_stock_value: deadStockValue,
        predicted_7d_volume: totalPredicted7dVolume,
      },
      forecasts,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  scanInvoice,
  copilotQuery,
  getDemandForecast,
};
