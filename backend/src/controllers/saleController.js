const pool = require("../config/db");
const { AppError } = require("../middleware/errorMiddleware");
const {
  parsePositiveInt,
  parseNonNegativeNumber,
  parsePositiveNumber,
} = require("../utils/validators");

const createSale = async (req, res, next) => {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    const customerId = parsePositiveInt(req.body.customer_id, "customer ID");
    const paidAmount = parseNonNegativeNumber(
      req.body.paid_amount,
      "Paid amount",
      0
    );
    const items = req.body.items;

    if (!Array.isArray(items) || items.length === 0) {
      throw new AppError(400, "At least one sale item is required");
    }

    const validatedItems = items.map((item, idx) => {
      const productId = parsePositiveInt(
        item.product_id,
        `item #${idx + 1} product ID`
      );
      const quantity = parsePositiveInt(
        item.quantity,
        `item #${idx + 1} quantity (must be a positive whole number)`
      );
      const unitRate = parsePositiveNumber(
        item.unit_rate,
        `Item #${idx + 1} unit rate`
      );
      return {
        product_id: productId,
        quantity,
        unit_rate: unitRate,
        total_price: quantity * unitRate,
      };
    });

    await client.query("BEGIN");
    transactionStarted = true;

    const customerResult = await client.query(
      "SELECT id FROM customers WHERE id = $1",
      [customerId]
    );
    if (customerResult.rows.length === 0) {
      throw new AppError(404, "Customer not found");
    }

    // Aggregate requested quantities per product so duplicate rows cannot oversell stock
    const requestedByProduct = new Map();
    for (const item of validatedItems) {
      requestedByProduct.set(
        item.product_id,
        (requestedByProduct.get(item.product_id) || 0) + item.quantity
      );
    }

    for (const [productId, requestedQty] of requestedByProduct.entries()) {
      const stockResult = await client.query(
        "SELECT current_stock, product_name FROM products WHERE id = $1 FOR UPDATE",
        [productId]
      );

      if (stockResult.rows.length === 0) {
        throw new AppError(400, `Product not found with ID ${productId}`);
      }

      const currentStock = Number(stockResult.rows[0].current_stock);
      const productName = stockResult.rows[0].product_name;

      if (currentStock < requestedQty) {
        throw new AppError(
          400,
          `Insufficient stock for ${productName}. Available: ${currentStock}, Requested: ${requestedQty}`
        );
      }
    }

    const totalAmount = validatedItems.reduce(
      (sum, item) => sum + item.total_price,
      0
    );
    const balanceAmount = totalAmount - paidAmount;

    const saleResult = await client.query(
      `INSERT INTO sales (customer_id, total_amount, paid_amount, balance_amount)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [customerId, totalAmount, paidAmount, balanceAmount]
    );

    const sale = saleResult.rows[0];

    for (const item of validatedItems) {
      await client.query(
        `INSERT INTO sale_items (sale_id, product_id, quantity, unit_rate, total_price)
         VALUES ($1, $2, $3, $4, $5)`,
        [sale.id, item.product_id, item.quantity, item.unit_rate, item.total_price]
      );

      await client.query(
        `UPDATE products
         SET current_stock = current_stock - $1
         WHERE id = $2`,
        [item.quantity, item.product_id]
      );
    }

    await client.query("COMMIT");
    transactionStarted = false;

    res.status(201).json({
      success: true,
      message: "Sale created successfully",
      sale,
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK").catch(() => {});
    }
    next(error);
  } finally {
    client.release();
  }
};

const getSales = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT 
        sales.*,
        customers.shop_name,
        customers.owner_name
       FROM sales
       LEFT JOIN customers ON customers.id = sales.customer_id
       ORDER BY sales.id DESC`
    );

    res.json({
      success: true,
      message: "Sales fetched successfully",
      count: result.rows.length,
      sales: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

const getSaleById = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id, "sale ID");

    const saleResult = await pool.query(
      `SELECT 
        sales.*,
        customers.shop_name,
        customers.owner_name,
        customers.phone AS customer_phone,
        customers.city AS customer_city
       FROM sales
       LEFT JOIN customers ON customers.id = sales.customer_id
       WHERE sales.id = $1`,
      [id]
    );

    if (saleResult.rows.length === 0) {
      throw new AppError(404, "Sale not found");
    }

    const itemsResult = await pool.query(
      `SELECT
        sale_items.*,
        products.product_name,
        products.packaging_size,
        products.category
       FROM sale_items
       LEFT JOIN products ON products.id = sale_items.product_id
       WHERE sale_items.sale_id = $1
       ORDER BY sale_items.id ASC`,
      [id]
    );

    res.json({
      success: true,
      message: "Sale fetched successfully",
      sale: saleResult.rows[0],
      items: itemsResult.rows,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createSale,
  getSales,
  getSaleById,
};
