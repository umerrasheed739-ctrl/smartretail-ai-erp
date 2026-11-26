const pool = require("../config/db");
const { AppError } = require("../middleware/errorMiddleware");
const {
  parsePositiveInt,
  parseNonNegativeNumber,
  parseNonEmptyString,
  parseOptionalString,
} = require("../utils/validators");

const createVendor = async (req, res, next) => {
  try {
    const name = parseNonEmptyString(req.body.name, "Vendor name");
    const company = parseOptionalString(req.body.company);
    const phone = parseOptionalString(req.body.phone);
    const city = parseOptionalString(req.body.city);
    const openingBalance = parseNonNegativeNumber(
      req.body.opening_balance,
      "Opening balance",
      0
    );

    const result = await pool.query(
      `INSERT INTO vendors (name, company, phone, city, opening_balance)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [name, company, phone, city, openingBalance]
    );

    res.status(201).json({
      success: true,
      message: "Vendor created successfully",
      vendor: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

const getVendors = async (req, res, next) => {
  try {
    const result = await pool.query("SELECT * FROM vendors ORDER BY id DESC");

    res.json({
      success: true,
      message: "Vendors fetched successfully",
      count: result.rows.length,
      vendors: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

const getVendorById = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, "vendor ID");

    const result = await pool.query("SELECT * FROM vendors WHERE id = $1", [id]);

    if (result.rows.length === 0) {
      throw new AppError(404, "Vendor not found");
    }

    res.json({
      success: true,
      message: "Vendor fetched successfully",
      vendor: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

const updateVendor = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, "vendor ID");
    const name = parseNonEmptyString(req.body.name, "Vendor name");
    const company = parseOptionalString(req.body.company);
    const phone = parseOptionalString(req.body.phone);
    const city = parseOptionalString(req.body.city);
    const openingBalance = parseNonNegativeNumber(
      req.body.opening_balance,
      "Opening balance",
      0
    );

    const result = await pool.query(
      `UPDATE vendors
       SET name = $1,
           company = $2,
           phone = $3,
           city = $4,
           opening_balance = $5
       WHERE id = $6
       RETURNING *`,
      [name, company, phone, city, openingBalance, id]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, "Vendor not found");
    }

    res.json({
      success: true,
      message: "Vendor updated successfully",
      vendor: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

const deleteVendor = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, "vendor ID");

    const result = await pool.query(
      "DELETE FROM vendors WHERE id = $1 RETURNING *",
      [id]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, "Vendor not found");
    }

    res.json({
      success: true,
      message: "Vendor deleted successfully",
      vendor: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createVendor,
  getVendors,
  getVendorById,
  updateVendor,
  deleteVendor,
};
