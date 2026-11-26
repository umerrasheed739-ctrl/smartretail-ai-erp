const pool = require("../config/db");
const { AppError } = require("../middleware/errorMiddleware");
const {
  parsePositiveInt,
  parseNonNegativeNumber,
  parsePositiveNumber,
} = require("../utils/validators");

const createPurchase = async (req, res, next) => {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    const vendorId = parsePositiveInt(req.body.vendor_id, "vendor ID");
    const paidAmount = parseNonNegativeNumber(
      req.body.paid_amount,
      "Paid amount",
      0
    );
    const items = req.body.items;

    if (!Array.isArray(items) || items.length === 0) {
      throw new AppError(400, "At least one purchase item is required");
    }

    const validatedItems = items.map((item, idx) => {
      const productId = parsePositiveInt(
        item.product_id,
        `item #${idx + 1} product ID`
      );
      const quantity = parsePositiveInt(
        item.quantity,
        `item #${idx + 1} quantity (must be a positive whole number)`
      );
      const unitRate = parsePositiveNumber(
        item.unit_rate,
        `Item #${idx + 1} unit rate`
      );
      return {
        product_id: productId,
        quantity,
        unit_rate: unitRate,
        total_price: quantity * unitRate,
      };
    });

    await client.query("BEGIN");
    transactionStarted = true;

    const vendorResult = await client.query(
      "SELECT id FROM vendors WHERE id = $1",
      [vendorId]
    );
    if (vendorResult.rows.length === 0) {
      throw new AppError(404, "Vendor not found");
    }

    let totalAmount = 0;
    for (const item of validatedItems) {
      const productResult = await client.query(
        "SELECT id FROM products WHERE id = $1",
        [item.product_id]
      );
      if (productResult.rows.length === 0) {
        throw new AppError(400, `Product not found with ID ${item.product_id}`);
      }
      totalAmount += item.total_price;
    }

    const balanceAmount = totalAmount - paidAmount;

    const purchaseResult = await client.query(
      `INSERT INTO purchases (vendor_id, total_amount, paid_amount, balance_amount)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [vendorId, totalAmount, paidAmount, balanceAmount]
    );

    const purchase = purchaseResult.rows[0];

    for (const item of validatedItems) {
      await client.query(
        `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_rate, total_price)
         VALUES ($1, $2, $3, $4, $5)`,
        [purchase.id, item.product_id, item.quantity, item.unit_rate, item.total_price]
      );

      await client.query(
        `UPDATE products
         SET current_stock = current_stock + $1
         WHERE id = $2`,
        [item.quantity, item.product_id]
      );
    }

    await client.query("COMMIT");
    transactionStarted = false;

    res.status(201).json({
      success: true,
      message: "Purchase created successfully",
      purchase,
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK").catch(() => {});
    }
    next(error);
  } finally {
    client.release();
  }
};

const getPurchases = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT 
        purchases.*,
        vendors.name AS vendor_name,
        vendors.company AS vendor_company
       FROM purchases
       LEFT JOIN vendors ON vendors.id = purchases.vendor_id
       ORDER BY purchases.id DESC`
    );

    res.json({
      success: true,
      message: "Purchases fetched successfully",
      count: result.rows.length,
      purchases: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

const getPurchaseById = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, "purchase ID");

    const purchaseResult = await pool.query(
      `SELECT 
        purchases.*,
        vendors.name AS vendor_name,
        vendors.company AS vendor_company,
        vendors.phone AS vendor_phone,
        vendors.city AS vendor_city
       FROM purchases
       LEFT JOIN vendors ON vendors.id = purchases.vendor_id
       WHERE purchases.id = $1`,
      [id]
    );

    if (purchaseResult.rows.length === 0) {
      throw new AppError(404, "Purchase not found");
    }

    const itemsResult = await pool.query(
      `SELECT
        purchase_items.*,
        products.product_name,
        products.packaging_size,
        products.category
       FROM purchase_items
       LEFT JOIN products ON products.id = purchase_items.product_id
       WHERE purchase_items.purchase_id = $1
       ORDER BY purchase_items.id ASC`,
      [id]
    );

    res.json({
      success: true,
      message: "Purchase fetched successfully",
      purchase: purchaseResult.rows[0],
      items: itemsResult.rows,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createPurchase,
  getPurchases,
  getPurchaseById,
};
