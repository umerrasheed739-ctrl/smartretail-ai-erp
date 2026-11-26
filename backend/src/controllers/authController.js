const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../config/db");
const { AppError } = require("../middleware/errorMiddleware");
const { parseNonEmptyString } = require("../utils/validators");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const registerUser = async (req, res, next) => {
  try {
    const name = parseNonEmptyString(req.body.name, "Name");
    const email = parseNonEmptyString(req.body.email, "Email").toLowerCase();
    const password = req.body.password;

    if (!EMAIL_REGEX.test(email)) {
      throw new AppError(400, "Please provide a valid email address");
    }

    if (typeof password !== "string" || password.length < 6) {
      throw new AppError(400, "Password must be at least 6 characters long");
    }

    const existingUser = await pool.query(
      "SELECT id FROM users WHERE LOWER(email) = $1",
      [email]
    );

    if (existingUser.rows.length > 0) {
      throw new AppError(400, "User already exists with this email");
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO users (name, email, password)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, role, created_at`,
      [name, email, hashedPassword]
    );

    res.status(201).json({
      success: true,
      message: "User registered successfully",
      user: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

const loginUser = async (req, res, next) => {
  try {
    const email = parseNonEmptyString(req.body.email, "Email").toLowerCase();
    const password = req.body.password;

    if (typeof password !== "string" || password.length === 0) {
      throw new AppError(400, "Email and password are required");
    }

    const result = await pool.query(
      "SELECT id, name, email, password, role FROM users WHERE LOWER(email) = $1",
      [email]
    );

    if (result.rows.length === 0) {
      throw new AppError(401, "Invalid email or password");
    }

    const user = result.rows[0];
    const isPasswordMatch = await bcrypt.compare(password, user.password);

    if (!isPasswordMatch) {
      throw new AppError(401, "Invalid email or password");
    }

    const token = jwt.sign(
      {
        id: user.id,
        email: user.email,
        role: user.role,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "7d",
      }
    );

    res.json({
      success: true,
      message: "Login successful",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    next(error);
  }
};

const getMe = async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id, name, email, role, created_at FROM users WHERE id = $1",
      [req.user.id]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, "User not found");
    }

    res.json({
      success: true,
      message: "User fetched successfully",
      user: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  registerUser,
  loginUser,
  getMe,
};
