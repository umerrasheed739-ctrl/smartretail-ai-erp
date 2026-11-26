const pool = require("../config/db");
const { AppError } = require("../middleware/errorMiddleware");
const {
  parsePositiveInt,
  parseNonNegativeNumber,
  parseNonEmptyString,
  parseOptionalString,
} = require("../utils/validators");

const createCustomer = async (req, res, next) => {
  try {
    const shopName = parseNonEmptyString(req.body.shop_name, "Shop name");
    const ownerName = parseOptionalString(req.body.owner_name);
    const phone = parseOptionalString(req.body.phone);
    const city = parseOptionalString(req.body.city);
    const openingBalance = parseNonNegativeNumber(
      req.body.opening_balance,
      "Opening balance",
      0
    );

    const result = await pool.query(
      `INSERT INTO customers (shop_name, owner_name, phone, city, opening_balance)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [shopName, ownerName, phone, city, openingBalance]
    );

    res.status(201).json({
      success: true,
      message: "Customer created successfully",
      customer: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

const getCustomers = async (req, res, next) => {
  try {
    const result = await pool.query("SELECT * FROM customers ORDER BY id DESC");

    res.json({
      success: true,
      message: "Customers fetched successfully",
      count: result.rows.length,
      customers: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

const getCustomerById = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, "customer ID");

    const result = await pool.query("SELECT * FROM customers WHERE id = $1", [
      id,
    ]);

    if (result.rows.length === 0) {
      throw new AppError(404, "Customer not found");
    }

    res.json({
      success: true,
      message: "Customer fetched successfully",
      customer: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

const updateCustomer = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, "customer ID");
    const shopName = parseNonEmptyString(req.body.shop_name, "Shop name");
    const ownerName = parseOptionalString(req.body.owner_name);
    const phone = parseOptionalString(req.body.phone);
    const city = parseOptionalString(req.body.city);
    const openingBalance = parseNonNegativeNumber(
      req.body.opening_balance,
      "Opening balance",
      0
    );

    const result = await pool.query(
      `UPDATE customers
       SET shop_name = $1,
           owner_name = $2,
           phone = $3,
           city = $4,
           opening_balance = $5
       WHERE id = $6
       RETURNING *`,
      [shopName, ownerName, phone, city, openingBalance, id]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, "Customer not found");
    }

    res.json({
      success: true,
      message: "Customer updated successfully",
      customer: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

const deleteCustomer = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, "customer ID");

    const result = await pool.query(
      "DELETE FROM customers WHERE id = $1 RETURNING *",
      [id]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, "Customer not found");
    }

    res.json({
      success: true,
      message: "Customer deleted successfully",
      customer: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createCustomer,
  getCustomers,
  getCustomerById,
  updateCustomer,
  deleteCustomer,
};
