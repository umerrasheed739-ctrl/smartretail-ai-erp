const { AppError } = require("../middleware/errorMiddleware");

const parsePositiveInt = (value, fieldName = "ID") => {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(400, `Invalid ${fieldName}`);
  }
  return num;
};

const parseNonNegativeNumber = (value, fieldName, defaultValue = 0) => {
  if (value === undefined || value === null || value === "") {
    return defaultValue;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw new AppError(400, `${fieldName} must be a non-negative number`);
  }
  return num;
};

const parsePositiveNumber = (value, fieldName) => {
  if (value === undefined || value === null || value === "") {
    throw new AppError(400, `${fieldName} is required and must be greater than 0`);
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw new AppError(400, `${fieldName} must be greater than 0`);
  }
  return num;
};

const parseNonEmptyString = (value, fieldName) => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new AppError(400, `${fieldName} is required`);
  }
  return value.trim();
};

const parseOptionalString = (value) => {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
};

module.exports = {
  parsePositiveInt,
  parseNonNegativeNumber,
  parsePositiveNumber,
  parseNonEmptyString,
  parseOptionalString,
};
