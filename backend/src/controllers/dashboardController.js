const pool = require("../config/db");

const getDashboardSummary = async (req, res, next) => {
  try {
    const customerReceivablesResult = await pool.query(`
      SELECT 
        COALESCE(SUM(opening_balance), 0) AS total_opening_balance
      FROM customers
    `);

    const salesResult = await pool.query(`
      SELECT 
        COALESCE(SUM(total_amount), 0) AS total_sales,
        COALESCE(SUM(paid_amount), 0) AS total_sales_paid
      FROM sales
    `);

    const customerPaymentsResult = await pool.query(`
      SELECT 
        COALESCE(SUM(amount), 0) AS total_customer_payments
      FROM customer_payments
    `);

    const vendorPayablesResult = await pool.query(`
      SELECT 
        COALESCE(SUM(opening_balance), 0) AS total_opening_balance
      FROM vendors
    `);

    const purchasesResult = await pool.query(`
      SELECT 
        COALESCE(SUM(total_amount), 0) AS total_purchases,
        COALESCE(SUM(paid_amount), 0) AS total_purchase_paid
      FROM purchases
    `);

    const vendorPaymentsResult = await pool.query(`
      SELECT 
        COALESCE(SUM(amount), 0) AS total_vendor_payments
      FROM vendor_payments
    `);

    const todaySalesResult = await pool.query(`
      SELECT 
        COALESCE(SUM(total_amount), 0) AS today_sales
      FROM sales
      WHERE DATE(created_at) = CURRENT_DATE
    `);

    const lowStockResult = await pool.query(`
      SELECT 
        COUNT(*) AS low_stock_count
      FROM products
      WHERE current_stock <= min_stock_alert
    `);

    const customerOpeningBalance = Number(
      customerReceivablesResult.rows[0].total_opening_balance
    );
    const totalSales = Number(salesResult.rows[0].total_sales);
    const totalSalesPaid = Number(salesResult.rows[0].total_sales_paid);
    const totalCustomerPayments = Number(
      customerPaymentsResult.rows[0].total_customer_payments
    );

    const totalMarketReceivables =
      customerOpeningBalance + totalSales - totalSalesPaid - totalCustomerPayments;

    const vendorOpeningBalance = Number(
      vendorPayablesResult.rows[0].total_opening_balance
    );
    const totalPurchases = Number(purchasesResult.rows[0].total_purchases);
    const totalPurchasePaid = Number(purchasesResult.rows[0].total_purchase_paid);
    const totalVendorPayments = Number(
      vendorPaymentsResult.rows[0].total_vendor_payments
    );

    const totalVendorPayables =
      vendorOpeningBalance + totalPurchases - totalPurchasePaid - totalVendorPayments;

    res.json({
      success: true,
      message: "Dashboard summary fetched successfully",
      summary: {
        total_market_receivables: totalMarketReceivables,
        total_vendor_payables: totalVendorPayables,
        today_sales: Number(todaySalesResult.rows[0].today_sales),
        low_stock_warnings: Number(lowStockResult.rows[0].low_stock_count),
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getDashboardSummary,
};
