import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "../api/api";
import { formatPKR } from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import ConfirmModal from "../components/ConfirmModal";
import "./Vendors.css";

function Vendors() {
  const [vendors, setVendors] = useState([]);
  const [formData, setFormData] = useState({
    name: "",
    company: "",
    phone: "",
    city: "",
    opening_balance: "",
  });
  const [fetching, setFetching] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const { showSuccess, showError } = useToast();

  const fetchVendors = async () => {
    setFetching(true);
    try {
      const response = await api.get("/vendors");
      setVendors(response.data.vendors || []);
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to load vendors"));
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => {
    fetchVendors();
  }, []);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const openingBalance = Number(formData.opening_balance || 0);
    if (openingBalance < 0) {
      showError("Opening balance cannot be negative");
      return;
    }

    setSaving(true);
    try {
      await api.post("/vendors", {
        ...formData,
        opening_balance: openingBalance,
      });

      setFormData({
        name: "",
        company: "",
        phone: "",
        city: "",
        opening_balance: "",
      });

      showSuccess("Vendor added successfully");
      await fetchVendors();
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to add vendor"));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/vendors/${deleteTarget.id}`);
      showSuccess(`Vendor "${deleteTarget.name}" deleted successfully`);
      setDeleteTarget(null);
      await fetchVendors();
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to delete vendor"));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="vendors-page">
      <div className="page-header">
        <div>
          <h2>Vendors</h2>
          <p>Manage paint suppliers and payable balances</p>
        </div>
      </div>

      <div className="vendor-form-card">
        <h3>Add New Vendor</h3>

        <form onSubmit={handleSubmit} className="vendor-form">
          <input
            type="text"
            name="name"
            placeholder="Vendor name"
            value={formData.name}
            onChange={handleChange}
            required
          />

          <input
            type="text"
            name="company"
            placeholder="Company"
            value={formData.company}
            onChange={handleChange}
          />

          <input
            type="text"
            name="phone"
            placeholder="Phone"
            value={formData.phone}
            onChange={handleChange}
          />

          <input
            type="text"
            name="city"
            placeholder="City"
            value={formData.city}
            onChange={handleChange}
          />

          <input
            type="number"
            min="0"
            step="any"
            name="opening_balance"
            placeholder="Opening balance"
            value={formData.opening_balance}
            onChange={handleChange}
          />

          <button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Add Vendor"}
          </button>
        </form>
      </div>

      <div className="table-card">
        <h3>Vendor List</h3>

        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Vendor</th>
              <th>Company</th>
              <th>Phone</th>
              <th>City</th>
              <th>Opening Balance</th>
              <th>Action</th>
            </tr>
          </thead>

          <tbody>
            {fetching ? (
              <tr>
                <td colSpan="7" className="empty-cell">
                  Loading vendors...
                </td>
              </tr>
            ) : vendors.length === 0 ? (
              <tr>
                <td colSpan="7" className="empty-cell">
                  No vendors found
                </td>
              </tr>
            ) : (
              vendors.map((vendor) => (
                <tr key={vendor.id}>
                  <td>{vendor.id}</td>
                  <td>{vendor.name}</td>
                  <td>{vendor.company || "-"}</td>
                  <td>{vendor.phone || "-"}</td>
                  <td>{vendor.city || "-"}</td>
                  <td>{formatPKR(vendor.opening_balance)}</td>
                  <td>
                    <button
                      type="button"
                      className="delete-btn"
                      onClick={() => setDeleteTarget(vendor)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Vendor"
        message={`Are you sure you want to delete vendor "${deleteTarget?.name || ""}"? This action cannot be undone.`}
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default Vendors;
