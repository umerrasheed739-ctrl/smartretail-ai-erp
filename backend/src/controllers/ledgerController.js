const pool = require("../config/db");
const PDFDocument = require("pdfkit");
const { AppError } = require("../middleware/errorMiddleware");
const {
  parsePositiveInt,
  parsePositiveNumber,
  parseOptionalString,
} = require("../utils/validators");

const parseOptionalDate = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(400, "Invalid payment date");
  }
  return date.toISOString();
};

const parsePaymentMode = (value) => {
  const mode = parseOptionalString(value) || "Cash";
  if (mode.length > 30) {
    throw new AppError(400, "Payment mode must be 30 characters or less");
  }
  return mode;
};

const addCustomerPayment = async (req, res, next) => {
  try {
    const customerId = parsePositiveInt(req.body.customer_id, "customer ID");
    const amount = parsePositiveNumber(req.body.amount, "Payment amount");
    const paymentMode = parsePaymentMode(req.body.payment_mode);
    const paymentDate = parseOptionalDate(req.body.payment_date);
    const note = parseOptionalString(req.body.note);

    const customerCheck = await pool.query(
      "SELECT id FROM customers WHERE id = $1",
      [customerId]
    );
    if (customerCheck.rows.length === 0) {
      throw new AppError(404, "Customer not found");
    }

    const result = await pool.query(
      `INSERT INTO customer_payments (customer_id, amount, payment_mode, payment_date, note)
       VALUES ($1, $2, $3, COALESCE($4::timestamp, CURRENT_TIMESTAMP), $5)
       RETURNING *`,
      [customerId, amount, paymentMode, paymentDate, note]
    );

    res.status(201).json({
      success: true,
      message: "Customer payment added successfully",
      payment: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

const addVendorPayment = async (req, res, next) => {
  try {
    const vendorId = parsePositiveInt(req.body.vendor_id, "vendor ID");
    const amount = parsePositiveNumber(req.body.amount, "Payment amount");
    const paymentMode = parsePaymentMode(req.body.payment_mode);
    const paymentDate = parseOptionalDate(req.body.payment_date);
    const note = parseOptionalString(req.body.note);

    const vendorCheck = await pool.query(
      "SELECT id FROM vendors WHERE id = $1",
      [vendorId]
    );
    if (vendorCheck.rows.length === 0) {
      throw new AppError(404, "Vendor not found");
    }

    const result = await pool.query(
      `INSERT INTO vendor_payments (vendor_id, amount, payment_mode, payment_date, note)
       VALUES ($1, $2, $3, COALESCE($4::timestamp, CURRENT_TIMESTAMP), $5)
       RETURNING *`,
      [vendorId, amount, paymentMode, paymentDate, note]
    );

    res.status(201).json({
      success: true,
      message: "Vendor payment added successfully",
      payment: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

const getCustomerLedger = async (req, res, next) => {
  try {
    const customerId = parsePositiveInt(req.params.customerId, "customer ID");

    const customerResult = await pool.query(
      "SELECT * FROM customers WHERE id = $1",
      [customerId]
    );

    if (customerResult.rows.length === 0) {
      throw new AppError(404, "Customer not found");
    }

    const salesResult = await pool.query(
      `SELECT 
        id,
        total_amount,
        paid_amount,
        balance_amount,
        created_at
       FROM sales
       WHERE customer_id = $1
       ORDER BY created_at ASC, id ASC`,
      [customerId]
    );

    const paymentsResult = await pool.query(
      `SELECT 
        id,
        amount,
        payment_mode,
        payment_date,
        note
       FROM customer_payments
       WHERE customer_id = $1
       ORDER BY payment_date ASC, id ASC`,
      [customerId]
    );

    const customer = customerResult.rows[0];

    const totalSales = salesResult.rows.reduce(
      (sum, sale) => sum + Number(sale.total_amount),
      0
    );

    const invoicePaid = salesResult.rows.reduce(
      (sum, sale) => sum + Number(sale.paid_amount),
      0
    );

    const extraPayments = paymentsResult.rows.reduce(
      (sum, payment) => sum + Number(payment.amount),
      0
    );

    const openingBalance = Number(customer.opening_balance || 0);
    const totalReceived = invoicePaid + extraPayments;
    const remainingBalance = openingBalance + totalSales - totalReceived;

    res.json({
      success: true,
      message: "Customer ledger fetched successfully",
      customer,
      summary: {
        opening_balance: openingBalance,
        total_sales: totalSales,
        invoice_paid: invoicePaid,
        extra_payments: extraPayments,
        total_received: totalReceived,
        total_paid: totalReceived,
        remaining_balance: remainingBalance,
      },
      sales: salesResult.rows,
      payments: paymentsResult.rows,
    });
  } catch (error) {
    next(error);
  }
};

const getVendorLedger = async (req, res, next) => {
  try {
    const vendorId = parsePositiveInt(req.params.vendorId, "vendor ID");

    const vendorResult = await pool.query(
      "SELECT * FROM vendors WHERE id = $1",
      [vendorId]
    );

    if (vendorResult.rows.length === 0) {
      throw new AppError(404, "Vendor not found");
    }

    const purchasesResult = await pool.query(
      `SELECT 
        id,
        total_amount,
        paid_amount,
        balance_amount,
        created_at
       FROM purchases
       WHERE vendor_id = $1
       ORDER BY created_at ASC, id ASC`,
      [vendorId]
    );

    const paymentsResult = await pool.query(
      `SELECT 
        id,
        amount,
        payment_mode,
        payment_date,
        note
       FROM vendor_payments
       WHERE vendor_id = $1
       ORDER BY payment_date ASC, id ASC`,
      [vendorId]
    );

    const vendor = vendorResult.rows[0];

    const totalPurchases = purchasesResult.rows.reduce(
      (sum, purchase) => sum + Number(purchase.total_amount),
      0
    );

    const invoicePaid = purchasesResult.rows.reduce(
      (sum, purchase) => sum + Number(purchase.paid_amount),
      0
    );

    const extraPayments = paymentsResult.rows.reduce(
      (sum, payment) => sum + Number(payment.amount),
      0
    );

    const openingBalance = Number(vendor.opening_balance || 0);
    const totalPaid = invoicePaid + extraPayments;
    const remainingPayable = openingBalance + totalPurchases - totalPaid;

    res.json({
      success: true,
      message: "Vendor ledger fetched successfully",
      vendor,
      summary: {
        opening_balance: openingBalance,
        total_purchases: totalPurchases,
        invoice_paid: invoicePaid,
        extra_payments: extraPayments,
        total_paid: totalPaid,
        remaining_payable: remainingPayable,
      },
      purchases: purchasesResult.rows,
      payments: paymentsResult.rows,
    });
  } catch (error) {
    next(error);
  }
};

const downloadCustomerLedgerPdf = async (req, res, next) => {
  try {
    const customerId = parsePositiveInt(req.params.customerId, "customer ID");

    const customerResult = await pool.query(
      "SELECT * FROM customers WHERE id = $1",
      [customerId]
    );

    if (customerResult.rows.length === 0) {
      throw new AppError(404, "Customer not found");
    }

    const customer = customerResult.rows[0];

    const salesResult = await pool.query(
      "SELECT * FROM sales WHERE customer_id = $1 ORDER BY created_at ASC, id ASC",
      [customerId]
    );

    const paymentsResult = await pool.query(
      "SELECT * FROM customer_payments WHERE customer_id = $1 ORDER BY payment_date ASC, id ASC",
      [customerId]
    );

    const totalSales = salesResult.rows.reduce(
      (sum, sale) => sum + Number(sale.total_amount || 0),
      0
    );

    const invoicePaid = salesResult.rows.reduce(
      (sum, sale) => sum + Number(sale.paid_amount || 0),
      0
    );

    const extraPaid = paymentsResult.rows.reduce(
      (sum, payment) => sum + Number(payment.amount || 0),
      0
    );

    const openingBalance = Number(customer.opening_balance || 0);
    const totalReceivable = openingBalance + totalSales;
    const totalPaid = invoicePaid + extraPaid;
    const remainingBalance = totalReceivable - totalPaid;

    const doc = new PDFDocument({ margin: 50 });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=customer_ledger_${customerId}.pdf`
    );

    doc.pipe(res);

    doc.fontSize(20).text("Paint Warehouse ERP", { align: "center" });
    doc.moveDown(0.5);
    doc.fontSize(15).text("Customer Ledger Report", { align: "center" });
    doc.moveDown();

    doc.fontSize(12).text(`Customer: ${customer.shop_name}`);
    doc.text(`Owner: ${customer.owner_name || "-"}`);
    doc.text(`Phone: ${customer.phone || "-"}`);
    doc.text(`City: ${customer.city || "-"}`);
    doc.moveDown();

    doc.fontSize(14).text("Summary");
    doc.moveDown(0.5);
    doc.fontSize(11).text(`Opening Balance: PKR ${openingBalance.toLocaleString()}`);
    doc.text(`Total Sales: PKR ${totalSales.toLocaleString()}`);
    doc.text(`Invoice Paid: PKR ${invoicePaid.toLocaleString()}`);
    doc.text(`Extra Payments: PKR ${extraPaid.toLocaleString()}`);
    doc.text(`Total Paid: PKR ${totalPaid.toLocaleString()}`);
    doc.text(`Remaining Receivable: PKR ${remainingBalance.toLocaleString()}`);
    doc.moveDown();

    doc.fontSize(14).text("Sales Invoices");
    doc.moveDown(0.5);

    if (salesResult.rows.length === 0) {
      doc.fontSize(11).text("No sales found.");
    } else {
      salesResult.rows.forEach((sale) => {
        const dateStr = sale.created_at
          ? new Date(sale.created_at).toLocaleDateString()
          : "-";
        doc
          .fontSize(10.5)
          .text(
            `Sale #${sale.id} (${dateStr}) | Total: PKR ${Number(
              sale.total_amount
            ).toLocaleString()} | Paid: PKR ${Number(
              sale.paid_amount
            ).toLocaleString()} | Balance: PKR ${Number(
              sale.balance_amount
            ).toLocaleString()}`
          );
      });
    }

    doc.moveDown();
    doc.fontSize(14).text("Extra Payments");
    doc.moveDown(0.5);

    if (paymentsResult.rows.length === 0) {
      doc.fontSize(11).text("No payments found.");
    } else {
      paymentsResult.rows.forEach((payment) => {
        const dateStr = payment.payment_date
          ? new Date(payment.payment_date).toLocaleDateString()
          : "-";
        const noteText = payment.note ? ` | Note: ${payment.note}` : "";
        doc
          .fontSize(10.5)
          .text(
            `Payment #${payment.id} (${dateStr}) | Amount: PKR ${Number(
              payment.amount
            ).toLocaleString()} | Mode: ${payment.payment_mode || "Cash"}${noteText}`
          );
      });
    }

    doc.end();
  } catch (error) {
    next(error);
  }
};

const downloadVendorLedgerPdf = async (req, res, next) => {
  try {
    const vendorId = parsePositiveInt(req.params.vendorId, "vendor ID");

    const vendorResult = await pool.query(
      "SELECT * FROM vendors WHERE id = $1",
      [vendorId]
    );

    if (vendorResult.rows.length === 0) {
      throw new AppError(404, "Vendor not found");
    }

    const vendor = vendorResult.rows[0];

    const purchasesResult = await pool.query(
      "SELECT * FROM purchases WHERE vendor_id = $1 ORDER BY created_at ASC, id ASC",
      [vendorId]
    );

    const paymentsResult = await pool.query(
      "SELECT * FROM vendor_payments WHERE vendor_id = $1 ORDER BY payment_date ASC, id ASC",
      [vendorId]
    );

    const totalPurchases = purchasesResult.rows.reduce(
      (sum, purchase) => sum + Number(purchase.total_amount || 0),
      0
    );

    const invoicePaid = purchasesResult.rows.reduce(
      (sum, purchase) => sum + Number(purchase.paid_amount || 0),
      0
    );

    const extraPaid = paymentsResult.rows.reduce(
      (sum, payment) => sum + Number(payment.amount || 0),
      0
    );

    const openingBalance = Number(vendor.opening_balance || 0);
    const totalPayable = openingBalance + totalPurchases;
    const totalPaid = invoicePaid + extraPaid;
    const remainingPayable = totalPayable - totalPaid;

    const doc = new PDFDocument({ margin: 50 });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=vendor_ledger_${vendorId}.pdf`
    );

    doc.pipe(res);

    doc.fontSize(20).text("Paint Warehouse ERP", { align: "center" });
    doc.moveDown(0.5);
    doc.fontSize(15).text("Vendor Ledger Report", { align: "center" });
    doc.moveDown();

    doc.fontSize(12).text(`Vendor: ${vendor.name}`);
    doc.text(`Company: ${vendor.company || "-"}`);
    doc.text(`Phone: ${vendor.phone || "-"}`);
    doc.text(`City: ${vendor.city || "-"}`);
    doc.moveDown();

    doc.fontSize(14).text("Summary");
    doc.moveDown(0.5);
    doc.fontSize(11).text(`Opening Balance: PKR ${openingBalance.toLocaleString()}`);
    doc.text(`Total Purchases: PKR ${totalPurchases.toLocaleString()}`);
    doc.text(`Invoice Paid: PKR ${invoicePaid.toLocaleString()}`);
    doc.text(`Extra Payments: PKR ${extraPaid.toLocaleString()}`);
    doc.text(`Total Paid: PKR ${totalPaid.toLocaleString()}`);
    doc.text(`Remaining Payable: PKR ${remainingPayable.toLocaleString()}`);
    doc.moveDown();

    doc.fontSize(14).text("Purchase Invoices");
    doc.moveDown(0.5);

    if (purchasesResult.rows.length === 0) {
      doc.fontSize(11).text("No purchases found.");
    } else {
      purchasesResult.rows.forEach((purchase) => {
        const dateStr = purchase.created_at
          ? new Date(purchase.created_at).toLocaleDateString()
          : "-";
        doc
          .fontSize(10.5)
          .text(
            `Purchase #${purchase.id} (${dateStr}) | Total: PKR ${Number(
              purchase.total_amount
            ).toLocaleString()} | Paid: PKR ${Number(
              purchase.paid_amount
            ).toLocaleString()} | Balance: PKR ${Number(
              purchase.balance_amount
            ).toLocaleString()}`
          );
      });
    }

    doc.moveDown();
    doc.fontSize(14).text("Extra Payments");
    doc.moveDown(0.5);

    if (paymentsResult.rows.length === 0) {
      doc.fontSize(11).text("No payments found.");
    } else {
      paymentsResult.rows.forEach((payment) => {
        const dateStr = payment.payment_date
          ? new Date(payment.payment_date).toLocaleDateString()
          : "-";
        const noteText = payment.note ? ` | Note: ${payment.note}` : "";
        doc
          .fontSize(10.5)
          .text(
            `Payment #${payment.id} (${dateStr}) | Amount: PKR ${Number(
              payment.amount
            ).toLocaleString()} | Mode: ${payment.payment_mode || "Cash"}${noteText}`
          );
      });
    }

    doc.end();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  addCustomerPayment,
  addVendorPayment,
  getCustomerLedger,
  getVendorLedger,
  downloadCustomerLedgerPdf,
  downloadVendorLedgerPdf,
};
