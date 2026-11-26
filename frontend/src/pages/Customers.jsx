import { useEffect, useMemo, useState } from "react";
import api, { extractErrorMessage } from "../api/api";
import { formatDate, formatPKR } from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import ConfirmModal from "../components/ConfirmModal";
import "./Customers.css";

function Customers() {
  const [customers, setCustomers] = useState([]);
  const [formData, setFormData] = useState({
    shop_name: "",
    owner_name: "",
    phone: "",
    city: "",
    opening_balance: "",
  });
  const [fetching, setFetching] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Ledger Modal State
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [ledgerData, setLedgerData] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const { showSuccess, showError } = useToast();

  const fetchCustomers = async () => {
    setFetching(true);
    try {
      const response = await api.get("/customers");
      setCustomers(response.data.customers || []);
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to load customers"));
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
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
      await api.post("/customers", {
        ...formData,
        opening_balance: openingBalance,
      });

      setFormData({
        shop_name: "",
        owner_name: "",
        phone: "",
        city: "",
        opening_balance: "",
      });

      showSuccess("Customer added successfully");
      await fetchCustomers();
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to add customer"));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/customers/${deleteTarget.id}`);
      showSuccess(`Customer "${deleteTarget.shop_name}" deleted successfully`);
      setDeleteTarget(null);
      await fetchCustomers();
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to delete customer"));
    } finally {
      setDeleting(false);
    }
  };

  // Open Ledger Modal & Fetch API
  const handleOpenLedger = async (customer) => {
    setSelectedCustomer(customer);
    setLedgerLoading(true);
    try {
      const res = await api.get(`/ledgers/customer/${customer.id}`);
      setLedgerData(res.data);
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to load customer ledger"));
    } finally {
      setLedgerLoading(false);
    }
  };

  // Add Extra Customer Payment
  const handleAddPayment = async (e) => {
    e.preventDefault();
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      showError("Payment amount must be greater than 0");
      return;
    }

    setSavingPayment(true);
    try {
      await api.post("/ledgers/customer-payment", {
        customer_id: selectedCustomer.id,
        amount,
        note: paymentNote,
      });

      setPaymentAmount("");
      setPaymentNote("");
      showSuccess("Payment recorded successfully");
      await handleOpenLedger(selectedCustomer);
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to record payment"));
    } finally {
      setSavingPayment(false);
    }
  };

  // Download PDF Ledger
  const handleDownloadPdf = async () => {
    if (!selectedCustomer) return;
    setDownloadingPdf(true);
    try {
      const response = await api.get(
        `/ledgers/customer/${selectedCustomer.id}/pdf`,
        { responseType: "blob" }
      );
      const url = window.URL.createObjectURL(
        new Blob([response.data], { type: "application/pdf" })
      );
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `customer_ledger_${selectedCustomer.id}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showSuccess("Customer ledger PDF downloaded");
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to download PDF"));
    } finally {
      setDownloadingPdf(false);
    }
  };

  const modalTransactions = useMemo(() => {
    if (!ledgerData) return [];

    const salesRows = (ledgerData.sales || []).map((sale) => ({
      date: sale.created_at,
      type: `Sale #${sale.id}`,
      amount: sale.total_amount,
      note: `Paid on invoice: ${formatPKR(sale.paid_amount)} | Balance: ${formatPKR(sale.balance_amount)}`,
    }));

    const paymentRows = (ledgerData.payments || []).map((p) => ({
      date: p.payment_date,
      type: `Payment #${p.id}`,
      amount: p.amount,
      note: `${p.payment_mode || "Cash"}${p.note ? ` - ${p.note}` : ""}`,
    }));

    return [...salesRows, ...paymentRows].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  }, [ledgerData]);

  return (
    <div className="customers-page">
      <div className="page-header">
        <div>
          <h2>Customers</h2>
          <p>Manage shops, owners and market receivables</p>
        </div>
      </div>

      <div className="customer-form-card">
        <h3>Add New Customer</h3>

        <form onSubmit={handleSubmit} className="customer-form">
          <input
            type="text"
            name="shop_name"
            placeholder="Shop name"
            value={formData.shop_name}
            onChange={handleChange}
            required
          />

          <input
            type="text"
            name="owner_name"
            placeholder="Owner name"
            value={formData.owner_name}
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
            {saving ? "Saving..." : "Add Customer"}
          </button>
        </form>
      </div>

      <div className="table-card">
        <h3>Customer List</h3>

        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Shop</th>
              <th>Owner</th>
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
                  Loading customers...
                </td>
              </tr>
            ) : customers.length === 0 ? (
              <tr>
                <td colSpan="7" className="empty-cell">
                  No customers found
                </td>
              </tr>
            ) : (
              customers.map((customer) => (
                <tr key={customer.id}>
                  <td>{customer.id}</td>
                  <td>{customer.shop_name}</td>
                  <td>{customer.owner_name || "-"}</td>
                  <td>{customer.phone || "-"}</td>
                  <td>{customer.city || "-"}</td>
                  <td>{formatPKR(customer.opening_balance)}</td>
                  <td className="action-btns">
                    <button
                      type="button"
                      className="ledger-btn"
                      onClick={() => handleOpenLedger(customer)}
                    >
                      Ledger
                    </button>
                    <button
                      type="button"
                      className="delete-btn"
                      onClick={() => setDeleteTarget(customer)}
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

      {/* LEDGER MODAL */}
      {selectedCustomer && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h3>Ledger - {selectedCustomer.shop_name}</h3>
              <button
                type="button"
                className="close-btn"
                onClick={() => setSelectedCustomer(null)}
              >
                ✕
              </button>
            </div>

            {ledgerLoading ? (
              <p>Loading ledger details...</p>
            ) : (
              <div>
                <div className="ledger-summary">
                  <div>
                    Total Sales:{" "}
                    <strong>{formatPKR(ledgerData?.summary?.total_sales)}</strong>
                  </div>
                  <div>
                    Total Paid:{" "}
                    <strong>{formatPKR(ledgerData?.summary?.total_received)}</strong>
                  </div>
                  <div>
                    Balance:{" "}
                    <strong>{formatPKR(ledgerData?.summary?.remaining_balance)}</strong>
                  </div>
                  <button
                    type="button"
                    className="pdf-btn"
                    onClick={handleDownloadPdf}
                    disabled={downloadingPdf}
                  >
                    {downloadingPdf ? "Downloading..." : "Download PDF"}
                  </button>
                </div>

                <form onSubmit={handleAddPayment} className="payment-form">
                  <h4>Record Extra Payment</h4>
                  <div className="payment-inputs">
                    <input
                      type="number"
                      min="1"
                      step="any"
                      placeholder="Amount"
                      value={paymentAmount}
                      onChange={(e) => setPaymentAmount(e.target.value)}
                      required
                    />
                    <input
                      type="text"
                      placeholder="Note / Reference"
                      value={paymentNote}
                      onChange={(e) => setPaymentNote(e.target.value)}
                    />
                    <button type="submit" disabled={savingPayment}>
                      {savingPayment ? "Saving..." : "Save Payment"}
                    </button>
                  </div>
                </form>

                <h4>Transaction History</h4>
                <div className="history-table-wrapper">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Type</th>
                        <th>Amount</th>
                        <th>Note / Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {modalTransactions.length === 0 ? (
                        <tr>
                          <td colSpan="4" className="empty-cell">
                            No transactions found
                          </td>
                        </tr>
                      ) : (
                        modalTransactions.map((item, idx) => (
                          <tr key={idx}>
                            <td>{formatDate(item.date)}</td>
                            <td>{item.type}</td>
                            <td>{formatPKR(item.amount)}</td>
                            <td>{item.note || "-"}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Customer"
        message={`Are you sure you want to delete customer "${deleteTarget?.shop_name || ""}"? This action cannot be undone.`}
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default Customers;
