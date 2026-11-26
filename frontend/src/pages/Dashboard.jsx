import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, DollarSign, ShoppingBag, Wallet, RefreshCw, Sparkles } from "lucide-react";
import api, { extractErrorMessage } from "../api/api";
import { formatPKR } from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import "./Dashboard.css";

function Dashboard() {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { showError } = useToast();

  const fetchDashboard = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/dashboard/summary");
      setSummary(response.data.summary || response.data);
    } catch (err) {
      const msg = extractErrorMessage(err, "Failed to load dashboard summary");
      setError(msg);
      showError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  if (loading) {
    return (
      <div className="loading-box">
        <div className="spinner" />
        <span>Loading dashboard summary...</span>
      </div>
    );
  }

  return (
    <div className="dashboard-page">
      <div className="dashboard-header-row">
        <div>
          <h2>Warehouse Overview</h2>
          <p>Real-time snapshot of receivables, payables, sales, and inventory alerts</p>
        </div>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="refresh-btn"
            style={{ background: "#eff6ff", borderColor: "#93c5fd", color: "#1d4ed8" }}
            onClick={() => window.dispatchEvent(new Event("open-ai-copilot"))}
          >
            <Sparkles size={16} />
            Ask AI Copilot
          </button>
          <button
            type="button"
            className="refresh-btn"
            onClick={fetchDashboard}
            disabled={loading}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>
      </div>

      {error && <div className="alert-banner alert-error">{error}</div>}

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon blue">
            <Wallet size={24} />
          </div>
          <div className="stat-info">
            <p className="stat-label">Market Receivables</p>
            <h2 className="stat-value">
              {formatPKR(summary?.total_market_receivables)}
            </h2>
            <Link to="/ledgers/customers" className="stat-link">
              View Customer Ledger →
            </Link>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon red">
            <DollarSign size={24} />
          </div>
          <div className="stat-info">
            <p className="stat-label">Vendor Payables</p>
            <h2 className="stat-value">
              {formatPKR(summary?.total_vendor_payables)}
            </h2>
            <Link to="/ledgers/vendors" className="stat-link">
              View Vendor Ledger →
            </Link>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon green">
            <ShoppingBag size={24} />
          </div>
          <div className="stat-info">
            <p className="stat-label">Today Sales</p>
            <h2 className="stat-value">{formatPKR(summary?.today_sales)}</h2>
            <Link to="/sales" className="stat-link">
              Create Sale Invoice →
            </Link>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon orange">
            <AlertTriangle size={24} />
          </div>
          <div className="stat-info">
            <p className="stat-label">Low Stock Warnings</p>
            <h2 className="stat-value">
              {Number(summary?.low_stock_warnings || 0)} Items
            </h2>
            <Link to="/low-stock" className="stat-link">
              Inspect Stock Alerts →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Dashboard;
