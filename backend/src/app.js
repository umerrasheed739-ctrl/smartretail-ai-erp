const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const pool = require("./config/db");
const { protect } = require("./middleware/authMiddleware");
const { notFound, errorHandler } = require("./middleware/errorMiddleware");

const vendorRoutes = require("./routes/vendorRoutes");
const customerRoutes = require("./routes/customerRoutes");
const productRoutes = require("./routes/productRoutes");
const purchaseRoutes = require("./routes/purchaseRoutes");
const saleRoutes = require("./routes/saleRoutes");
const ledgerRoutes = require("./routes/ledgerRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const stockRoutes = require("./routes/stockRoutes");
const authRoutes = require("./routes/authRoutes");
const aiRoutes = require("./routes/aiRoutes");

const app = express();

// Trust proxy (required for express-rate-limit behind Koyeb/Render/Railway reverse proxies)
app.set("trust proxy", 1);

// Security headers
app.use(helmet());

// Dynamic CORS: allow localhost:5173 + any origins in FRONTEND_URL env var (comma-separated)
const allowedOrigins = new Set([
  "http://localhost:5173",
  ...(process.env.FRONTEND_URL || "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean),
]);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. curl, Postman, server-to-server)
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS: origin '${origin}' is not allowed`));
      }
    },
    credentials: true,
  })
);

// Limit JSON payload size
app.use(express.json({ limit: "1mb" }));

// Rate limiters
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests, please try again later.",
  },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many authentication attempts, please try again after 15 minutes.",
  },
});

app.use("/api", apiLimiter);
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);

// Public health check route
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Paint Warehouse ERP Backend is running",
  });
});

// Protected DB check route (never exposes raw database errors)
app.get("/api/test-db", protect, async (req, res, next) => {
  try {
    const result = await pool.query("SELECT NOW()");
    res.json({
      success: true,
      message: "Database connected successfully",
      time: result.rows[0].now,
    });
  } catch (error) {
    next(error);
  }
});

// Public auth routes (/login, /register; /me is protected inside authRoutes)
app.use("/api/auth", authRoutes);

// Protected API routes
app.use("/api/vendors", protect, vendorRoutes);
app.use("/api/customers", protect, customerRoutes);
app.use("/api/products", protect, productRoutes);
app.use("/api/purchases", protect, purchaseRoutes);
app.use("/api/sales", protect, saleRoutes);
app.use("/api/ledgers", protect, ledgerRoutes);
app.use("/api/dashboard", protect, dashboardRoutes);
app.use("/api/stock", protect, stockRoutes);
app.use("/api/ai", protect, aiRoutes);

// Centralized 404 & error handlers
app.use(notFound);
app.use(errorHandler);

module.exports = app;
