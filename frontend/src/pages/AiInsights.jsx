import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  AlertOctagon,
  PackageX,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
} from "lucide-react";
import api, { extractErrorMessage } from "../api/api";
import { formatPKR } from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import "./AiInsights.css";

const STATUS_LABELS = {
  CRITICAL_REORDER: "Critical Reorder",
  REORDER_SOON: "Reorder Soon",
  HEALTHY: "Healthy",
  DEAD_STOCK: "Dead Stock",
};

function AiInsights() {
  const navigate = useNavigate();
  const [forecastData, setForecastData] = useState(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const { showError } = useToast();

  const fetchForecast = async () => {
    setLoading(true);
    try {
      const res = await api.get("/ai/forecast");
      setForecastData(res.data);
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to load AI demand forecast"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchForecast();
  }, []);

  const forecasts = forecastData?.forecasts || [];
  const summary = forecastData?.summary || {};

  const filteredForecasts = useMemo(() => {
    if (statusFilter === "ALL") return forecasts;
    return forecasts.filter((item) => item.status === statusFilter);
  }, [forecasts, statusFilter]);

  const handleCreateAutoPo = (item) => {
    navigate("/purchases", {
      state: {
        prefillProductId: item.product_id,
        prefillQuantity:
          item.recommended_reorder_qty > 0
            ? item.recommended_reorder_qty
            : Math.max(10, item.min_stock_alert * 2),
        prefillUnitRate: item.estimated_unit_cost || "",
      },
    });
  };

  if (loading) {
    return (
      <div className="loading-box">
        <div className="spinner" />
        <span>Computing 90-day weighted demand forecasts...</span>
      </div>
    );
  }

  return (
    <div className="ai-insights-page">
      <div className="ai-header-card">
        <div>
          <h2>AI Demand Forecasting &amp; Reorder Intelligence</h2>
          <p>
            90-day weighted moving average, day-of-week trend, and safety stock
            optimization
          </p>
        </div>
        <button
          type="button"
          className="refresh-btn"
          onClick={fetchForecast}
          disabled={loading}
        >
          <RefreshCw size={16} />
          Recalculate Forecast
        </button>
      </div>

      <div className="ai-kpi-grid">
        <div className="ai-kpi-card">
          <div className="ai-kpi-icon red">
            <AlertOctagon size={22} />
          </div>
          <div>
            <span>Items to Reorder This Week</span>
            <strong>{summary.reorder_this_week || 0} Products</strong>
            <small>
              {summary.critical_reorder_count || 0} Critical •{" "}
              {summary.reorder_soon_count || 0} Soon
            </small>
          </div>
        </div>

        <div className="ai-kpi-card">
          <div className="ai-kpi-icon amber">
            <PackageX size={22} />
          </div>
          <div>
            <span>Dead Stock Value (30d+ Idle)</span>
            <strong>{formatPKR(summary.dead_stock_value)}</strong>
            <small>
              {summary.dead_stock_count || 0} Products (
              {summary.dead_stock_units || 0} idle units)
            </small>
          </div>
        </div>

        <div className="ai-kpi-card">
          <div className="ai-kpi-icon blue">
            <TrendingUp size={22} />
          </div>
          <div>
            <span>Predicted 7-Day Volume</span>
            <strong>{summary.predicted_7d_volume || 0} Units</strong>
            <small>Across {summary.total_products || 0} active SKUs</small>
          </div>
        </div>
      </div>

      <div className="ai-table-card">
        <div className="ai-table-toolbar">
          <h3>
            <Activity size={18} style={{ verticalAlign: "middle", marginRight: 8 }} />
            SKU Demand &amp; Reorder Recommendations
          </h3>

          <div className="ai-filter-pills">
            {[
              { key: "ALL", label: "All" },
              { key: "CRITICAL_REORDER", label: "Critical Reorder" },
              { key: "REORDER_SOON", label: "Reorder Soon" },
              { key: "HEALTHY", label: "Healthy" },
              { key: "DEAD_STOCK", label: "Dead Stock" },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`ai-filter-pill ${
                  statusFilter === tab.key ? "active" : ""
                }`}
                onClick={() => setStatusFilter(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Stock</th>
              <th>Avg Daily Sales</th>
              <th>7d Demand</th>
              <th>30d Demand</th>
              <th>Stockout ETA</th>
              <th>Recommended Reorder</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {filteredForecasts.length === 0 ? (
              <tr>
                <td colSpan="9" className="empty-cell">
                  No products match this forecast category
                </td>
              </tr>
            ) : (
              filteredForecasts.map((item) => (
                <tr key={item.product_id}>
                  <td>
                    <strong>{item.product_name}</strong>
                    <div className="ai-subtext">
                      {item.packaging_size || "-"}
                      {item.category ? ` • ${item.category}` : ""}
                    </div>
                  </td>
                  <td>{item.current_stock}</td>
                  <td>{item.avg_daily_sales} / day</td>
                  <td>{item.predicted_7d_demand}</td>
                  <td>{item.predicted_30d_demand}</td>
                  <td>
                    {item.days_until_stockout !== null
                      ? `${item.days_until_stockout} days`
                      : "No recent sales"}
                  </td>
                  <td>
                    <strong>{item.recommended_reorder_qty} units</strong>
                  </td>
                  <td>
                    <span className={`ai-status-badge ${item.status}`}>
                      {STATUS_LABELS[item.status] || item.status}
                    </span>
                  </td>
                  <td>
                    {(item.status === "CRITICAL_REORDER" ||
                      item.status === "REORDER_SOON") ? (
                      <button
                        type="button"
                        className="auto-po-btn"
                        onClick={() => handleCreateAutoPo(item)}
                      >
                        <ShoppingCart size={14} />
                        Create Auto-PO
                      </button>
                    ) : (
                      <span className="ai-subtext">—</span>
                    )}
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

export default AiInsights;
