class AppError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
  }
}

const notFound = (req, res, next) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.originalUrl}`,
  });
};

const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = err.statusCode || 500;
  let message = err.message || "Internal server error";

  if (err.name === "MulterError") {
    statusCode = 400;
    message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Uploaded file is too large (max 5MB allowed)"
        : err.message;
  } else if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    statusCode = 400;
    message = "Invalid JSON payload";
  } else if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
    statusCode = 401;
    message = "Not authorized, token invalid or expired";
  } else if (err.code === "23505") {
    statusCode = 409;
    message = "A record with this value already exists";
  } else if (err.code === "23503") {
    statusCode = 400;
    message = "Cannot complete operation because this record is referenced by existing transactions";
  } else if (err.code === "22P02") {
    statusCode = 400;
    message = "Invalid ID or input format";
  } else if (err.code === "23502") {
    statusCode = 400;
    message = "A required field is missing";
  } else if (!err.isOperational) {
    console.error("Unhandled Server Error:", err);
    statusCode = 500;
    message = "Internal server error";
  }

  res.status(statusCode).json({
    success: false,
    message,
  });
};

module.exports = {
  AppError,
  notFound,
  errorHandler,
};
