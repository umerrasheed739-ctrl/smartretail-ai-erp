import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, PlusCircle, Search } from "lucide-react";
import api, { extractErrorMessage } from "../api/api";
import { formatDate, formatPKR } from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import "./Ledger.css";

const getTodayDate = () => new Date().toISOString().split("T")[0];

function VendorLedger() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [vendors, setVendors] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedVendorId, setSelectedVendorId] = useState(
    searchParams.get("vendorId") || ""
  );
  const [ledgerData, setLedgerData] = useState(null);
  const [loadingVendors, setLoadingVendors] = useState(true);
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
    const fetchVendors = async () => {
      setLoadingVendors(true);
      try {
        const res = await api.get("/vendors");
        const list = res.data.vendors || [];
        setVendors(list);

        if (!selectedVendorId && list.length > 0) {
          setSelectedVendorId(String(list[0].id));
        }
      } catch (err) {
        showError(extractErrorMessage(err, "Failed to load vendors"));
      } finally {
        setLoadingVendors(false);
      }
    };

    fetchVendors();
  }, []);

  const fetchVendorLedger = async (vendorId) => {
    if (!vendorId) {
      setLedgerData(null);
      return;
    }

    setLoadingLedger(true);
    try {
      const res = await api.get(`/ledgers/vendor/${vendorId}`);
      setLedgerData(res.data);
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to load vendor ledger"));
      setLedgerData(null);
    } finally {
      setLoadingLedger(false);
    }
  };

  useEffect(() => {
    if (selectedVendorId) {
      setSearchParams({ vendorId: selectedVendorId }, { replace: true });
      fetchVendorLedger(selectedVendorId);
    }
  }, [selectedVendorId]);

  const filteredVendors = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return vendors;
    return vendors.filter(
      (v) =>
        v.name?.toLowerCase().includes(term) ||
        v.company?.toLowerCase().includes(term) ||
        v.city?.toLowerCase().includes(term)
    );
  }, [vendors, searchTerm]);

  const transactions = useMemo(() => {
    if (!ledgerData) return [];

    const purchaseRows = (ledgerData.purchases || []).map((purchase) => ({
      key: `purchase-${purchase.id}`,
      date: purchase.created_at,
      type: "Purchase Invoice",
      badgeClass: "invoice",
      reference: `Purchase #${purchase.id}`,
      amount: Number(purchase.total_amount || 0),
      paid: Number(purchase.paid_amount || 0),
      details: `Invoice Total: ${formatPKR(purchase.total_amount)} | Paid on Invoice: ${formatPKR(purchase.paid_amount)}`,
    }));

    const paymentRows = (ledgerData.payments || []).map((payment) => ({
      key: `payment-${payment.id}`,
      date: payment.payment_date,
      type: "Extra Payment",
      badgeClass: "payment",
      reference: `Payment #${payment.id}`,
      amount: 0,
      paid: Number(payment.amount || 0),
      details: `${payment.payment_mode || "Cash"}${payment.note ? ` — ${payment.note}` : ""}`,
    }));

    return [...purchaseRows, ...paymentRows].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  }, [ledgerData]);

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!selectedVendorId) {
      showError("Please select a vendor first");
      return;
    }

    const numericAmount = Number(paymentForm.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      showError("Payment amount must be greater than 0");
      return;
    }

    setSavingPayment(true);
    try {
      await api.post("/ledgers/vendor-payment", {
        vendor_id: Number(selectedVendorId),
        amount: numericAmount,
        payment_date: paymentForm.payment_date || undefined,
        payment_mode: paymentForm.payment_mode,
        note: paymentForm.note,
      });

      showSuccess("Vendor payment recorded successfully");
      setPaymentForm({
        amount: "",
        payment_date: getTodayDate(),
        payment_mode: "Cash",
        note: "",
      });
      await fetchVendorLedger(selectedVendorId);
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to record vendor payment"));
    } finally {
      setSavingPayment(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!selectedVendorId) return;
    setDownloadingPdf(true);
    try {
      const response = await api.get(
        `/ledgers/vendor/${selectedVendorId}/pdf`,
        { responseType: "blob" }
      );
      const url = window.URL.createObjectURL(
        new Blob([response.data], { type: "application/pdf" })
      );
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `vendor_ledger_${selectedVendorId}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showSuccess("Vendor ledger PDF downloaded");
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to download vendor ledger PDF"));
    } finally {
      setDownloadingPdf(false);
    }
  };

  const summary = ledgerData?.summary;
  const vendor = ledgerData?.vendor;

  return (
    <div className="ledger-page">
      <div className="ledger-selector-card">
        <div className="ledger-selector-header">
          <div>
            <h2>Vendor Ledger</h2>
            <p>View supplier payables, payment history, and export PDF statements</p>
          </div>
          {selectedVendorId && (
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
              Filter Vendors
            </label>
            <input
              type="text"
              placeholder="Search by vendor name, company, or city..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label>Select Vendor</label>
            <select
              value={selectedVendorId}
              onChange={(e) => setSelectedVendorId(e.target.value)}
              disabled={loadingVendors}
            >
              <option value="">
                {loadingVendors ? "Loading vendors..." : "Choose a vendor"}
              </option>
              {filteredVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {v.company ? ` (${v.company})` : ""}
                  {v.city ? ` - ${v.city}` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        {vendor && (
          <div className="ledger-party-bar">
            <div className="ledger-party-meta">
              <span><strong>Vendor:</strong> {vendor.name}</span>
              <span><strong>Company:</strong> {vendor.company || "-"}</span>
              <span><strong>Phone:</strong> {vendor.phone || "-"}</span>
              <span><strong>City:</strong> {vendor.city || "-"}</span>
            </div>
          </div>
        )}
      </div>

      {!selectedVendorId ? (
        <div className="ledger-empty-state">
          Select a vendor above to view their ledger and payment history.
        </div>
      ) : loadingLedger ? (
        <div className="loading-box">
          <div className="spinner" />
          <span>Loading vendor ledger...</span>
        </div>
      ) : ledgerData ? (
        <>
          <div className="ledger-summary-grid">
            <div className="ledger-summary-card">
              <span>Opening Balance</span>
              <strong>{formatPKR(summary?.opening_balance)}</strong>
            </div>

            <div className="ledger-summary-card">
              <span>Total Purchases</span>
              <strong>{formatPKR(summary?.total_purchases)}</strong>
            </div>

            <div className="ledger-summary-card">
              <span>Total Paid</span>
              <strong>{formatPKR(summary?.total_paid)}</strong>
            </div>

            <div className="ledger-summary-card highlight-payable">
              <span>Remaining Payable</span>
              <strong>{formatPKR(summary?.remaining_payable)}</strong>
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
                  <th>Purchase Amount</th>
                  <th>Paid Amount</th>
                  <th>Details / Note</th>
                </tr>
              </thead>
              <tbody>
                {transactions.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="empty-cell">
                      No purchase or payment transactions found for this vendor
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

export default VendorLedger;
