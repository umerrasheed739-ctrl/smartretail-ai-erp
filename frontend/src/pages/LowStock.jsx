import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, RefreshCw, ShoppingCart } from "lucide-react";
import api, { extractErrorMessage } from "../api/api";
import { useToast } from "../context/ToastContext";
import "./LowStock.css";

function LowStock() {
  const [lowStockProducts, setLowStockProducts] = useState([]);
  const [allProducts, setAllProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const { showError } = useToast();

  const fetchStockData = async () => {
    setLoading(true);
    try {
      const [lowRes, reportRes] = await Promise.all([
        api.get("/stock/low"),
        api.get("/stock/report"),
      ]);
      setLowStockProducts(lowRes.data.products || []);
      setAllProducts(reportRes.data.products || []);
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to load stock report"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStockData();
  }, []);

  const outOfStockCount = lowStockProducts.filter(
    (p) => Number(p.current_stock) <= 0
  ).length;

  const getStockBadge = (currentStock, minAlert) => {
    const qty = Number(currentStock || 0);
    const min = Number(minAlert || 0);
    if (qty <= 0) {
      return <span className="stock-badge critical">Out of Stock</span>;
    }
    if (qty <= min) {
      return <span className="stock-badge low">Low Stock</span>;
    }
    return <span className="stock-badge healthy">In Stock</span>;
  };

  if (loading) {
    return (
      <div className="loading-box">
        <div className="spinner" />
        <span>Loading stock alerts and inventory report...</span>
      </div>
    );
  }

  return (
    <div className="low-stock-page">
      <div className="stock-header-card">
        <div>
          <h2>Low Stock Alerts & Warehouse Inventory</h2>
          <p>Monitor critical paint stock levels and restock directly via purchase invoices</p>
        </div>

        <div className="stock-header-actions">
          <button
            type="button"
            className="refresh-btn"
            onClick={fetchStockData}
            disabled={loading}
          >
            <RefreshCw size={16} />
            Refresh
          </button>

          <Link to="/purchases" className="quick-purchase-btn">
            <ShoppingCart size={16} />
            Create Purchase Invoice
          </Link>
        </div>
      </div>

      <div className="stock-kpi-grid">
        <div className="stock-kpi-card">
          <span>Total Products</span>
          <strong>{allProducts.length}</strong>
        </div>

        <div className="stock-kpi-card warning">
          <span>Low Stock Alerts</span>
          <strong>{lowStockProducts.length}</strong>
        </div>

        <div className="stock-kpi-card critical">
          <span>Out of Stock (Critical)</span>
          <strong>{outOfStockCount}</strong>
        </div>
      </div>

      <div className="stock-table-card">
        <div className="stock-table-title-row">
          <h3>
            <AlertTriangle
              size={18}
              style={{ verticalAlign: "middle", marginRight: 8, color: "#d97706" }}
            />
            Critical & Low Stock Items ({lowStockProducts.length})
          </h3>
        </div>

        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Product</th>
              <th>Packaging</th>
              <th>Category</th>
              <th>Current Stock</th>
              <th>Min Alert</th>
              <th>Status</th>
              <th>Quick Action</th>
            </tr>
          </thead>
          <tbody>
            {lowStockProducts.length === 0 ? (
              <tr>
                <td colSpan="8" className="empty-cell">
                  All products are stocked above minimum alert levels.
                </td>
              </tr>
            ) : (
              lowStockProducts.map((product) => (
                <tr key={product.id}>
                  <td>{product.id}</td>
                  <td><strong>{product.product_name}</strong></td>
                  <td>{product.packaging_size || "-"}</td>
                  <td>{product.category || "-"}</td>
                  <td>{product.current_stock}</td>
                  <td>{product.min_stock_alert}</td>
                  <td>
                    {getStockBadge(product.current_stock, product.min_stock_alert)}
                  </td>
                  <td>
                    <Link
                      to="/purchases"
                      state={{ prefillProductId: product.id }}
                      className="restock-link-btn"
                    >
                      <ShoppingCart size={14} />
                      Restock
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="stock-table-card">
        <div className="stock-table-title-row">
          <h3>Full Warehouse Stock Report ({allProducts.length})</h3>
        </div>

        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Product</th>
              <th>Packaging</th>
              <th>Category</th>
              <th>Current Stock</th>
              <th>Min Alert</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {allProducts.length === 0 ? (
              <tr>
                <td colSpan="7" className="empty-cell">
                  No products found in warehouse
                </td>
              </tr>
            ) : (
              allProducts.map((product) => (
                <tr key={product.id}>
                  <td>{product.id}</td>
                  <td>{product.product_name}</td>
                  <td>{product.packaging_size || "-"}</td>
                  <td>{product.category || "-"}</td>
                  <td>{product.current_stock}</td>
                  <td>{product.min_stock_alert}</td>
                  <td>
                    {getStockBadge(product.current_stock, product.min_stock_alert)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default LowStock;
