const { AppError } = require("../middleware/errorMiddleware");

const FORBIDDEN_KEYWORDS_REGEX =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|GRANT|REVOKE|EXEC|EXECUTE|CREATE|REPLACE|MERGE|CALL|COPY|VACUUM|ANALYZE|SET|INTO|DO|LOCK|COMMENT|REINDEX|CLUSTER|DISCARD|PREPARE|DEALLOCATE)\b/i;

const FORBIDDEN_TABLES_REGEX =
  /\b(users|pg_catalog|pg_toast|pg_stat|pg_authid|pg_roles|pg_user|pg_shadow|information_schema)\b/i;

const validateSafeReadOnlySql = (rawSql) => {
  if (typeof rawSql !== "string" || rawSql.trim().length === 0) {
    throw new AppError(400, "Generated SQL query is empty");
  }

  // Strip optional markdown fences if an LLM accidentally wraps the SQL
  let sql = rawSql
    .trim()
    .replace(/^```(?:sql)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  // Strip a single optional trailing semicolon
  sql = sql.replace(/;\s*$/, "").trim();

  if (!sql) {
    throw new AppError(400, "Generated SQL query is empty");
  }

  // Block SQL comments to prevent obfuscated injections
  if (sql.includes("--") || sql.includes("/*") || sql.includes("*/")) {
    throw new AppError(
      400,
      "Security Guard blocked query: SQL comments are not permitted"
    );
  }

  // Block multiple statements
  if (sql.includes(";")) {
    throw new AppError(
      400,
      "Security Guard blocked query: multiple SQL statements are not permitted"
    );
  }

  // Must strictly begin with SELECT or WITH
  if (!/^(SELECT|WITH)\b/i.test(sql)) {
    throw new AppError(
      400,
      "Security Guard blocked query: only read-only SELECT or WITH queries are allowed"
    );
  }

  // Block write/DDL/admin keywords
  const keywordMatch = sql.match(FORBIDDEN_KEYWORDS_REGEX);
  if (keywordMatch) {
    throw new AppError(
      400,
      `Security Guard blocked forbidden SQL keyword: ${keywordMatch[0].toUpperCase()}`
    );
  }

  // Block access to users table (credentials) and system catalogs
  const tableMatch = sql.match(FORBIDDEN_TABLES_REGEX);
  if (tableMatch) {
    throw new AppError(
      400,
      `Security Guard blocked restricted table or schema access: ${tableMatch[0]}`
    );
  }

  return sql;
};

module.exports = {
  validateSafeReadOnlySql,
};
