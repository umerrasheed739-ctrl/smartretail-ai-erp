const pool = require("../config/db");
const { AppError } = require("../middleware/errorMiddleware");
const {
  parsePositiveInt,
  parseNonNegativeNumber,
  parseNonEmptyString,
  parseOptionalString,
} = require("../utils/validators");

const createProduct = async (req, res, next) => {
  try {
    const productName = parseNonEmptyString(req.body.product_name, "Product name");
    const packagingSize = parseNonEmptyString(
      req.body.packaging_size,
      "Packaging size"
    );
    const category = parseOptionalString(req.body.category);
    const currentStock = parseNonNegativeNumber(
      req.body.current_stock,
      "Current stock",
      0
    );
    const minStockAlert = parseNonNegativeNumber(
      req.body.min_stock_alert,
      "Min stock alert",
      5
    );

    const result = await pool.query(
      `INSERT INTO products 
       (product_name, packaging_size, category, current_stock, min_stock_alert)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        productName,
        packagingSize,
        category,
        Math.floor(currentStock),
        Math.floor(minStockAlert),
      ]
    );

    res.status(201).json({
      success: true,
      message: "Product created successfully",
      product: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

const getProducts = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT *,
        CASE 
          WHEN current_stock <= min_stock_alert THEN true
          ELSE false
        END AS is_low_stock
       FROM products
       ORDER BY id DESC`
    );

    res.json({
      success: true,
      message: "Products fetched successfully",
      count: result.rows.length,
      products: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

const getProductById = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, "product ID");

    const result = await pool.query(
      `SELECT *,
        CASE 
          WHEN current_stock <= min_stock_alert THEN true
          ELSE false
        END AS is_low_stock
       FROM products
       WHERE id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, "Product not found");
    }

    res.json({
      success: true,
      message: "Product fetched successfully",
      product: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

const updateProduct = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, "product ID");
    const productName = parseNonEmptyString(req.body.product_name, "Product name");
    const packagingSize = parseNonEmptyString(
      req.body.packaging_size,
      "Packaging size"
    );
    const category = parseOptionalString(req.body.category);
    const currentStock = parseNonNegativeNumber(
      req.body.current_stock,
      "Current stock",
      0
    );
    const minStockAlert = parseNonNegativeNumber(
      req.body.min_stock_alert,
      "Min stock alert",
      5
    );

    const result = await pool.query(
      `UPDATE products
       SET product_name = $1,
           packaging_size = $2,
           category = $3,
           current_stock = $4,
           min_stock_alert = $5
       WHERE id = $6
       RETURNING *`,
      [
        productName,
        packagingSize,
        category,
        Math.floor(currentStock),
        Math.floor(minStockAlert),
        id,
      ]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, "Product not found");
    }

    res.json({
      success: true,
      message: "Product updated successfully",
      product: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

const deleteProduct = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, "product ID");

    const result = await pool.query(
      "DELETE FROM products WHERE id = $1 RETURNING *",
      [id]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, "Product not found");
    }

    res.json({
      success: true,
      message: "Product deleted successfully",
      product: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createProduct,
  getProducts,
  getProductById,
  updateProduct,
  deleteProduct,
};
