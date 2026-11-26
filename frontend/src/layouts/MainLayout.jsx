import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Truck,
  Users,
  Package,
  ShoppingCart,
  ReceiptText,
  BookOpen,
  FileSpreadsheet,
  AlertTriangle,
  Sparkles,
  LogOut,
} from "lucide-react";
import AiCopilot from "../components/AiCopilot";
import "./MainLayout.css";

const PAGE_TITLES = {
  "/": "Dashboard",
  "/dashboard": "Dashboard",
  "/vendors": "Vendors",
  "/customers": "Customers",
  "/products": "Products & Stock",
  "/purchases": "Purchases",
  "/sales": "Sales",
  "/ledgers/customers": "Customer Ledger",
  "/ledgers/vendors": "Vendor Ledger",
  "/low-stock": "Low Stock Alerts",
  "/ai-insights": "AI Demand & Insights",
};

function MainLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = JSON.parse(localStorage.getItem("user") || "{}");

  const pageTitle = PAGE_TITLES[location.pathname] || "SmartRetail AI ERP";

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login", { replace: true });
  };

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">SR</div>
          <div>
            <h2>SmartRetail AI</h2>
            <p>Warehouse &amp; Retail ERP</p>
          </div>
        </div>

        <nav className="nav-menu">
          <NavLink to="/dashboard">
            <LayoutDashboard size={18} />
            Dashboard
          </NavLink>

          <NavLink to="/vendors">
            <Truck size={18} />
            Vendors
          </NavLink>

          <NavLink to="/customers">
            <Users size={18} />
            Customers
          </NavLink>

          <NavLink to="/products">
            <Package size={18} />
            Products
          </NavLink>

          <NavLink to="/purchases">
            <ShoppingCart size={18} />
            Purchases
          </NavLink>

          <NavLink to="/sales">
            <ReceiptText size={18} />
            Sales
          </NavLink>

          <NavLink to="/ledgers/customers">
            <BookOpen size={18} />
            Customer Ledger
          </NavLink>

          <NavLink to="/ledgers/vendors">
            <FileSpreadsheet size={18} />
            Vendor Ledger
          </NavLink>

          <NavLink to="/low-stock">
            <AlertTriangle size={18} />
            Low Stock Alerts
          </NavLink>

          <NavLink to="/ai-insights">
            <Sparkles size={18} />
            AI Demand &amp; Insights
          </NavLink>
        </nav>

        <button className="logout-btn" onClick={logout}>
          <LogOut size={18} />
          Logout
        </button>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div>
            <h1>{pageTitle}</h1>
            <p>Welcome back, {user.name || "Admin"}</p>
          </div>
        </header>

        <section className="page-content">
          <Outlet />
        </section>
      </main>

      <AiCopilot />
    </div>
  );
}

export default MainLayout;
