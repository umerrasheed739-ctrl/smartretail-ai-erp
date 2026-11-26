const pool = require("../config/db");

const getStockReport = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
        id,
        product_name,
        packaging_size,
        category,
        current_stock,
        min_stock_alert,
        CASE
          WHEN current_stock <= min_stock_alert THEN true
          ELSE false
        END AS is_low_stock
       FROM products
       ORDER BY product_name ASC`
    );

    res.json({
      success: true,
      message: "Stock report fetched successfully",
      count: result.rows.length,
      products: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

const getLowStockProducts = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
        id,
        product_name,
        packaging_size,
        category,
        current_stock,
        min_stock_alert
       FROM products
       WHERE current_stock <= min_stock_alert
       ORDER BY current_stock ASC`
    );

    res.json({
      success: true,
      message: "Low stock products fetched successfully",
      count: result.rows.length,
      products: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getStockReport,
  getLowStockProducts,
};
