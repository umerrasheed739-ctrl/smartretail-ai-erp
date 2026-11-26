import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, PlusCircle, Search } from "lucide-react";
import api, { extractErrorMessage } from "../api/api";
import { formatDate, formatPKR } from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import "./Ledger.css";

const getTodayDate = () => new Date().toISOString().split("T")[0];

function CustomerLedger() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [customers, setCustomers] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState(
    searchParams.get("customerId") || ""
  );
  const [ledgerData, setLedgerData] = useState(null);
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const [paymentForm, setPaymentForm] = useState({
    amount: "",
    payment_date: getTodayDate(),
    payment_mode: "Cash",
    note: "",
  });

  const { showSuccess, showError } = useToast();

  useEffect(() => {
    const fetchCustomers = async () => {
      setLoadingCustomers(true);
      try {
        const res = await api.get("/customers");
        const list = res.data.customers || [];
        setCustomers(list);

        if (!selectedCustomerId && list.length > 0) {
          setSelectedCustomerId(String(list[0].id));
        }
      } catch (err) {
        showError(extractErrorMessage(err, "Failed to load customers"));
      } finally {
        setLoadingCustomers(false);
      }
    };

    fetchCustomers();
  }, []);

  const fetchCustomerLedger = async (customerId) => {
    if (!customerId) {
      setLedgerData(null);
      return;
    }

    setLoadingLedger(true);
    try {
      const res = await api.get(`/ledgers/customer/${customerId}`);
      setLedgerData(res.data);
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to load customer ledger"));
      setLedgerData(null);
    } finally {
      setLoadingLedger(false);
    }
  };

  useEffect(() => {
    if (selectedCustomerId) {
      setSearchParams({ customerId: selectedCustomerId }, { replace: true });
      fetchCustomerLedger(selectedCustomerId);
    }
  }, [selectedCustomerId]);

  const filteredCustomers = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return customers;
    return customers.filter(
      (c) =>
        c.shop_name?.toLowerCase().includes(term) ||
        c.owner_name?.toLowerCase().includes(term) ||
        c.city?.toLowerCase().includes(term)
    );
  }, [customers, searchTerm]);

  const transactions = useMemo(() => {
    if (!ledgerData) return [];

    const saleRows = (ledgerData.sales || []).map((sale) => ({
      key: `sale-${sale.id}`,
      date: sale.created_at,
      type: "Sale Invoice",
      badgeClass: "invoice",
      reference: `Sale #${sale.id}`,
      amount: Number(sale.total_amount || 0),
      paid: Number(sale.paid_amount || 0),
      balance: Number(sale.balance_amount || 0),
      details: `Invoice Total: ${formatPKR(sale.total_amount)} | Paid on Invoice: ${formatPKR(sale.paid_amount)}`,
    }));

    const paymentRows = (ledgerData.payments || []).map((payment) => ({
      key: `payment-${payment.id}`,
      date: payment.payment_date,
      type: "Extra Payment",
      badgeClass: "payment",
      reference: `Payment #${payment.id}`,
      amount: 0,
      paid: Number(payment.amount || 0),
      balance: -Number(payment.amount || 0),
      details: `${payment.payment_mode || "Cash"}${payment.note ? ` — ${payment.note}` : ""}`,
    }));

    return [...saleRows, ...paymentRows].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  }, [ledgerData]);

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      showError("Please select a customer first");
      return;
    }

    const numericAmount = Number(paymentForm.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      showError("Payment amount must be greater than 0");
      return;
    }

    setSavingPayment(true);
    try {
      await api.post("/ledgers/customer-payment", {
        customer_id: Number(selectedCustomerId),
        amount: numericAmount,
        payment_date: paymentForm.payment_date || undefined,
        payment_mode: paymentForm.payment_mode,
        note: paymentForm.note,
      });

      showSuccess("Customer payment recorded successfully");
      setPaymentForm({
        amount: "",
        payment_date: getTodayDate(),
        payment_mode: "Cash",
        note: "",
      });
      await fetchCustomerLedger(selectedCustomerId);
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to record customer payment"));
    } finally {
      setSavingPayment(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!selectedCustomerId) return;
    setDownloadingPdf(true);
    try {
      const response = await api.get(
        `/ledgers/customer/${selectedCustomerId}/pdf`,
        { responseType: "blob" }
      );
      const url = window.URL.createObjectURL(
        new Blob([response.data], { type: "application/pdf" })
      );
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `customer_ledger_${selectedCustomerId}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showSuccess("Customer ledger PDF downloaded");
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to download customer ledger PDF"));
    } finally {
      setDownloadingPdf(false);
    }
  };

  const summary = ledgerData?.summary;
  const customer = ledgerData?.customer;

  return (
    <div className="ledger-page">
      <div className="ledger-selector-card">
        <div className="ledger-selector-header">
          <div>
            <h2>Customer Ledger</h2>
            <p>View customer receivables, payment history, and export PDF statements</p>
          </div>
          {selectedCustomerId && (
            <button
              type="button"
              className="pdf-download-btn"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf || loadingLedger}
            >
              <Download size={16} />
              {downloadingPdf ? "Downloading..." : "Download Ledger PDF"}
            </button>
          )}
        </div>

        <div className="ledger-selector-controls">
          <div className="form-field">
            <label>
              <Search size={13} style={{ verticalAlign: "middle", marginRight: 4 }} />
              Filter Customers
            </label>
            <input
              type="text"
              placeholder="Search by shop name, owner, or city..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label>Select Customer</label>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              disabled={loadingCustomers}
            >
              <option value="">
                {loadingCustomers ? "Loading customers..." : "Choose a customer"}
              </option>
              {filteredCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.shop_name}
                  {c.owner_name ? ` (${c.owner_name})` : ""}
                  {c.city ? ` - ${c.city}` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        {customer && (
          <div className="ledger-party-bar">
            <div className="ledger-party-meta">
              <span><strong>Shop:</strong> {customer.shop_name}</span>
              <span><strong>Owner:</strong> {customer.owner_name || "-"}</span>
              <span><strong>Phone:</strong> {customer.phone || "-"}</span>
              <span><strong>City:</strong> {customer.city || "-"}</span>
            </div>
          </div>
        )}
      </div>

      {!selectedCustomerId ? (
        <div className="ledger-empty-state">
          Select a customer above to view their ledger and payment history.
        </div>
      ) : loadingLedger ? (
        <div className="loading-box">
          <div className="spinner" />
          <span>Loading customer ledger...</span>
        </div>
      ) : ledgerData ? (
        <>
          <div className="ledger-summary-grid">
            <div className="ledger-summary-card">
              <span>Opening Balance</span>
              <strong>{formatPKR(summary?.opening_balance)}</strong>
            </div>

            <div className="ledger-summary-card">
              <span>Total Sales</span>
              <strong>{formatPKR(summary?.total_sales)}</strong>
            </div>

            <div className="ledger-summary-card">
              <span>Total Paid</span>
              <strong>{formatPKR(summary?.total_received)}</strong>
            </div>

            <div className="ledger-summary-card highlight-receivable">
              <span>Remaining Receivable</span>
              <strong>{formatPKR(summary?.remaining_balance)}</strong>
            </div>
          </div>

          <div className="ledger-form-card">
            <h3>
              <PlusCircle size={18} style={{ verticalAlign: "middle", marginRight: 8 }} />
              Add Extra Payment
            </h3>

            <form onSubmit={handlePaymentSubmit} className="ledger-payment-form">
              <div className="form-field">
                <label>Amount (PKR)</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  placeholder="Enter amount"
                  value={paymentForm.amount}
                  onChange={(e) =>
                    setPaymentForm({ ...paymentForm, amount: e.target.value })
                  }
                  required
                />
              </div>

              <div className="form-field">
                <label>Payment Date</label>
                <input
                  type="date"
                  value={paymentForm.payment_date}
                  onChange={(e) =>
                    setPaymentForm({ ...paymentForm, payment_date: e.target.value })
                  }
                />
              </div>

              <div className="form-field">
                <label>Payment Mode</label>
                <select
                  value={paymentForm.payment_mode}
                  onChange={(e) =>
                    setPaymentForm({ ...paymentForm, payment_mode: e.target.value })
                  }
                >
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Online">Online</option>
                </select>
              </div>

              <div className="form-field">
                <label>Note / Reference</label>
                <input
                  type="text"
                  placeholder="Optional payment note"
                  value={paymentForm.note}
                  onChange={(e) =>
                    setPaymentForm({ ...paymentForm, note: e.target.value })
                  }
                />
              </div>

              <button
                type="submit"
                className="ledger-submit-btn"
                disabled={savingPayment}
              >
                {savingPayment ? "Saving..." : "Record Payment"}
              </button>
            </form>
          </div>

          <div className="ledger-table-card">
            <h3>Chronological Transactions</h3>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Reference</th>
                  <th>Billed Amount</th>
                  <th>Paid / Received</th>
                  <th>Details / Note</th>
                </tr>
              </thead>
              <tbody>
                {transactions.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="empty-cell">
                      No sales or payment transactions found for this customer
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx) => (
                    <tr key={tx.key}>
                      <td>{formatDate(tx.date)}</td>
                      <td>
                        <span className={`tx-badge ${tx.badgeClass}`}>
                          {tx.type}
                        </span>
                      </td>
                      <td>{tx.reference}</td>
                      <td>{tx.amount > 0 ? formatPKR(tx.amount) : "-"}</td>
                      <td>{formatPKR(tx.paid)}</td>
                      <td>{tx.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default CustomerLedger;
