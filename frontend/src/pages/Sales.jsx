import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "../api/api";
import { formatPKR } from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import "./Sales.css";

function Sales() {
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [sales, setSales] = useState([]);

  const [customerId, setCustomerId] = useState("");
  const [paidAmount, setPaidAmount] = useState("");
  const [item, setItem] = useState({
    product_id: "",
    quantity: "",
    unit_rate: "",
  });

  const [items, setItems] = useState([]);
  const [fetching, setFetching] = useState(true);
  const [loading, setLoading] = useState(false);

  const { showSuccess, showError } = useToast();

  const getArray = (data, key) => {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data[key])) return data[key];
    if (Array.isArray(data.data)) return data.data;
    return [];
  };

  const fetchData = async () => {
    setFetching(true);
    try {
      const [customersRes, productsRes, salesRes] = await Promise.all([
        api.get("/customers"),
        api.get("/products"),
        api.get("/sales"),
      ]);

      setCustomers(getArray(customersRes.data, "customers"));
      setProducts(getArray(productsRes.data, "products"));
      setSales(getArray(salesRes.data, "sales"));
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to load sales data"));
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const addItem = () => {
    const qty = Number(item.quantity);
    const rate = Number(item.unit_rate);

    if (!item.product_id) {
      showError("Please select a product");
      return;
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      showError("Quantity must be a positive whole number greater than 0");
      return;
    }
    if (!Number.isFinite(rate) || rate <= 0) {
      showError("Unit rate must be greater than 0");
      return;
    }

    setItems([
      ...items,
      {
        product_id: Number(item.product_id),
        quantity: qty,
        unit_rate: rate,
      },
    ]);

    setItem({
      product_id: "",
      quantity: "",
      unit_rate: "",
    });
  };

  const removeItem = (index) => {
    setItems(items.filter((_, itemIndex) => itemIndex !== index));
  };

  const totalAmount = items.reduce(
    (sum, row) => sum + Number(row.quantity) * Number(row.unit_rate),
    0
  );

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!customerId) {
      showError("Please select a customer");
      return;
    }
    if (items.length === 0) {
      showError("Please add at least one sale item");
      return;
    }

    const paid = Number(paidAmount || 0);
    if (!Number.isFinite(paid) || paid < 0) {
      showError("Paid amount cannot be negative");
      return;
    }

    setLoading(true);
    try {
      await api.post("/sales", {
        customer_id: Number(customerId),
        paid_amount: paid,
        items,
      });

      setCustomerId("");
      setPaidAmount("");
      setItems([]);

      showSuccess("Sale invoice created successfully");
      await fetchData();
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to create sale"));
    } finally {
      setLoading(false);
    }
  };

  const getProductName = (id) => {
    const product = products.find((p) => p.id === Number(id));
    return product ? product.product_name : "Product";
  };

  const getCustomerName = (sale) => {
    if (sale.shop_name) return sale.shop_name;
    const customer = customers.find((c) => c.id === Number(sale.customer_id));
    return customer ? customer.shop_name : "Customer";
  };

  return (
    <div className="sales-page">
      <div className="page-header">
        <div>
          <h2>Sales Invoice</h2>
          <p>Create customer sales invoices and reduce stock</p>
        </div>
      </div>

      <div className="sale-form-card">
        <h3>Create Sale</h3>

        <form onSubmit={handleSubmit}>
          <div className="sale-grid">
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              <option value="">Select customer</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.shop_name}
                </option>
              ))}
            </select>

            <input
              type="number"
              min="0"
              step="any"
              placeholder="Paid amount"
              value={paidAmount}
              onChange={(e) => setPaidAmount(e.target.value)}
            />
          </div>

          <div className="item-row">
            <select
              value={item.product_id}
              onChange={(e) =>
                setItem({ ...item, product_id: e.target.value })
              }
            >
              <option value="">Select product</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.product_name} - Stock: {product.current_stock}
                </option>
              ))}
            </select>

            <input
              type="number"
              min="1"
              step="1"
              placeholder="Quantity"
              value={item.quantity}
              onChange={(e) => setItem({ ...item, quantity: e.target.value })}
            />

            <input
              type="number"
              min="0.01"
              step="any"
              placeholder="Unit rate"
              value={item.unit_rate}
              onChange={(e) => setItem({ ...item, unit_rate: e.target.value })}
            />

            <button type="button" onClick={addItem} disabled={loading}>
              Add Item
            </button>
          </div>

          <div className="items-table">
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Qty</th>
                  <th>Rate</th>
                  <th>Total</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="empty-cell">
                      No items added
                    </td>
                  </tr>
                ) : (
                  items.map((row, index) => (
                    <tr key={index}>
                      <td>{getProductName(row.product_id)}</td>
                      <td>{row.quantity}</td>
                      <td>{formatPKR(row.unit_rate)}</td>
                      <td>{formatPKR(row.quantity * row.unit_rate)}</td>
                      <td>
                        <button
                          type="button"
                          className="delete-btn"
                          onClick={() => removeItem(index)}
                          disabled={loading}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="sale-summary">
            <strong>Total: {formatPKR(totalAmount)}</strong>
            <strong>Balance: {formatPKR(totalAmount - Number(paidAmount || 0))}</strong>
          </div>

          <button className="submit-btn" type="submit" disabled={loading}>
            {loading ? "Saving..." : "Create Sale"}
          </button>
        </form>
      </div>

      <div className="table-card">
        <h3>Sales List</h3>

        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Customer</th>
              <th>Total</th>
              <th>Paid</th>
              <th>Balance</th>
            </tr>
          </thead>

          <tbody>
            {fetching ? (
              <tr>
                <td colSpan="5" className="empty-cell">
                  Loading sales...
                </td>
              </tr>
            ) : sales.length === 0 ? (
              <tr>
                <td colSpan="5" className="empty-cell">
                  No sales found
                </td>
              </tr>
            ) : (
              sales.map((sale) => (
                <tr key={sale.id}>
                  <td>{sale.id}</td>
                  <td>{getCustomerName(sale)}</td>
                  <td>{formatPKR(sale.total_amount)}</td>
                  <td>{formatPKR(sale.paid_amount)}</td>
                  <td>{formatPKR(sale.balance_amount)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default Sales;
