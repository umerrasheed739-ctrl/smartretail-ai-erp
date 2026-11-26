import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { AlertTriangle, Camera, Sparkles, UploadCloud } from "lucide-react";
import api, { extractErrorMessage } from "../api/api";
import { formatPKR } from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import "./Purchases.css";

function Purchases() {
  const location = useLocation();
  const fileInputRef = useRef(null);

  const [vendors, setVendors] = useState([]);
  const [products, setProducts] = useState([]);
  const [purchases, setPurchases] = useState([]);

  const [vendorId, setVendorId] = useState("");
  const [paidAmount, setPaidAmount] = useState("");
  const [item, setItem] = useState({
    product_id: location.state?.prefillProductId
      ? String(location.state.prefillProductId)
      : "",
    quantity: location.state?.prefillQuantity
      ? String(location.state.prefillQuantity)
      : "",
    unit_rate: location.state?.prefillUnitRate
      ? String(location.state.prefillUnitRate)
      : "",
  });

  const [items, setItems] = useState([]);
  const [fetching, setFetching] = useState(true);
  const [loading, setLoading] = useState(false);

  // AI OCR State
  const [scanningOcr, setScanningOcr] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [ocrNotes, setOcrNotes] = useState("");
  const [ocrDetectedVendor, setOcrDetectedVendor] = useState("");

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
      const [vendorsRes, productsRes, purchasesRes] = await Promise.all([
        api.get("/vendors"),
        api.get("/products"),
        api.get("/purchases"),
      ]);

      setVendors(getArray(vendorsRes.data, "vendors"));
      setProducts(getArray(productsRes.data, "products"));
      setPurchases(getArray(purchasesRes.data, "purchases"));
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to load purchase data"));
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Auto-add prefilled Auto-PO item if navigated from AI Insights with product + qty + unit rate
  useEffect(() => {
    const state = location.state;
    if (
      state?.prefillProductId &&
      Number(state?.prefillQuantity) > 0 &&
      Number(state?.prefillUnitRate) > 0
    ) {
      setItems([
        {
          product_id: Number(state.prefillProductId),
          quantity: Number(state.prefillQuantity),
          unit_rate: Number(state.prefillUnitRate),
          confidence: 0.8,
          extracted_name: "AI Auto-PO Recommendation",
        },
      ]);
      setItem({ product_id: "", quantity: "", unit_rate: "" });
      showSuccess("Auto-PO item pre-filled! Select a vendor and review rate before saving.");
    }
  }, [location.state]);

  const handleScanInvoiceFile = async (file) => {
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      showError("Only JPEG, PNG, and WebP invoice images are supported.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showError("Invoice image must be 5MB or smaller.");
      return;
    }

    const formData = new FormData();
    formData.append("invoice_image", file);

    setScanningOcr(true);
    setOcrNotes("");
    setOcrDetectedVendor("");

    try {
      const res = await api.post("/ai/scan-invoice", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      const data = res.data;
      if (data.vendor_id) {
        setVendorId(String(data.vendor_id));
      }
      if (data.vendor_name_detected) {
        setOcrDetectedVendor(data.vendor_name_detected);
      }
      if (Number(data.paid_amount) > 0) {
        setPaidAmount(String(data.paid_amount));
      }
      if (Array.isArray(data.items) && data.items.length > 0) {
        setItems(
          data.items.map((it) => ({
            product_id: it.product_id ? Number(it.product_id) : "",
            extracted_name: it.extracted_name || "",
            quantity: Number(it.quantity) > 0 ? Number(it.quantity) : 1,
            unit_rate: Number(it.unit_rate) > 0 ? Number(it.unit_rate) : "",
            confidence:
              typeof it.confidence === "number" ? it.confidence : 0.5,
          }))
        );
      }
      setOcrNotes(data.raw_notes || "");
      showSuccess("Supplier bill scanned! Please review flagged items before saving.");
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to scan supplier bill"));
    } finally {
      setScanningOcr(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleScanInvoiceFile(file);
    }
  };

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
        confidence: 1,
      },
    ]);

    setItem({
      product_id: "",
      quantity: "",
      unit_rate: "",
    });
  };

  const updateItemRow = (index, field, value) => {
    setItems((prev) =>
      prev.map((row, idx) =>
        idx === index
          ? {
              ...row,
              [field]:
                field === "product_id"
                  ? value ? Number(value) : ""
                  : value === ""
                  ? ""
                  : Number(value),
            }
          : row
      )
    );
  };

  const removeItem = (index) => {
    setItems(items.filter((_, itemIndex) => itemIndex !== index));
  };

  const totalAmount = items.reduce(
    (sum, row) => sum + Number(row.quantity || 0) * Number(row.unit_rate || 0),
    0
  );

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!vendorId) {
      showError("Please select a vendor");
      return;
    }
    if (items.length === 0) {
      showError("Please add at least one purchase item");
      return;
    }

    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      if (!row.product_id) {
        showError(`Please select a valid product for item #${i + 1}`);
        return;
      }
      if (!Number.isInteger(Number(row.quantity)) || Number(row.quantity) <= 0) {
        showError(`Item #${i + 1} quantity must be a positive whole number`);
        return;
      }
      if (!Number.isFinite(Number(row.unit_rate)) || Number(row.unit_rate) <= 0) {
        showError(`Item #${i + 1} unit rate must be greater than 0`);
        return;
      }
    }

    const paid = Number(paidAmount || 0);
    if (!Number.isFinite(paid) || paid < 0) {
      showError("Paid amount cannot be negative");
      return;
    }

    setLoading(true);
    try {
      await api.post("/purchases", {
        vendor_id: Number(vendorId),
        paid_amount: paid,
        items: items.map((row) => ({
          product_id: Number(row.product_id),
          quantity: Number(row.quantity),
          unit_rate: Number(row.unit_rate),
        })),
      });

      setVendorId("");
      setPaidAmount("");
      setItems([]);
      setOcrNotes("");
      setOcrDetectedVendor("");

      showSuccess("Purchase invoice created successfully");
      await fetchData();
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to create purchase"));
    } finally {
      setLoading(false);
    }
  };

  const getVendorName = (purchase) => {
    if (purchase.vendor_name) return purchase.vendor_name;
    const vendor = vendors.find((v) => v.id === Number(purchase.vendor_id));
    return vendor ? vendor.name : "Vendor";
  };

  return (
    <div className="purchases-page">
      <div className="page-header">
        <div>
          <h2>Purchase Invoice</h2>
          <p>Create vendor purchase invoices, scan bills with Vision AI, and update stock</p>
        </div>
      </div>

      <div className="purchase-form-card">
        <div className="purchase-card-head">
          <h3>Create Purchase</h3>
          <span className="ai-ocr-pill">
            <Sparkles size={14} />
            AI Vision Ready
          </span>
        </div>

        {/* AI OCR Dropzone */}
        <div
          className={`ocr-dropzone ${isDragging ? "dragging" : ""} ${
            scanningOcr ? "scanning" : ""
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="ocr-hidden-input"
            onChange={(e) => handleScanInvoiceFile(e.target.files?.[0])}
            disabled={scanningOcr || loading}
          />

          <div className="ocr-dropzone-content">
            <div className="ocr-icon-circle">
              {scanningOcr ? <div className="spinner" /> : <UploadCloud size={22} />}
            </div>
            <div>
              <strong>
                {scanningOcr
                  ? "Scanning bill with Vision AI..."
                  : "Scan Supplier Bill (AI OCR)"}
              </strong>
              <p>
                {scanningOcr
                  ? "Extracting vendor, quantities, and unit rates from your invoice..."
                  : "Drag & drop a supplier invoice image (JPG, PNG, WebP up to 5MB) or click to upload"}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="ocr-upload-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={scanningOcr || loading}
          >
            <Camera size={16} />
            {scanningOcr ? "Scanning..." : "Scan Supplier Bill (AI OCR)"}
          </button>
        </div>

        {(ocrDetectedVendor || ocrNotes) && (
          <div className="ocr-meta-banner">
            {ocrDetectedVendor && (
              <span>
                <strong>Detected Supplier:</strong> {ocrDetectedVendor}
              </span>
            )}
            {ocrNotes && (
              <span>
                <strong>AI Notes:</strong> {ocrNotes}
              </span>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="purchase-grid">
            <select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
              <option value="">Select vendor</option>
              {vendors.map((vendor) => (
                <option key={vendor.id} value={vendor.id}>
                  {vendor.name}
                  {vendor.company ? ` (${vendor.company})` : ""}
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
                  {product.product_name}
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

            <button type="button" onClick={addItem} disabled={loading || scanningOcr}>
              Add Item
            </button>
          </div>

          <div className="items-table">
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Qty</th>
                  <th>Rate (PKR)</th>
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
                  items.map((row, index) => {
                    const needsVerification =
                      (typeof row.confidence === "number" && row.confidence < 0.85) ||
                      !row.product_id;

                    return (
                      <tr
                        key={index}
                        className={needsVerification ? "ocr-verify-row" : ""}
                      >
                        <td>
                          <div className="ocr-cell-stack">
                            <select
                              className="inline-table-input"
                              value={row.product_id}
                              onChange={(e) =>
                                updateItemRow(index, "product_id", e.target.value)
                              }
                            >
                              <option value="">Select matching product</option>
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.product_name}
                                </option>
                              ))}
                            </select>

                            {row.extracted_name && (
                              <div className="ocr-extracted-meta">
                                <span>OCR: {row.extracted_name}</span>
                                {needsVerification && (
                                  <span className="verify-badge">
                                    <AlertTriangle size={12} />
                                    Verify Rate/Qty
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                        <td>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            className="inline-table-input qty-input"
                            value={row.quantity}
                            onChange={(e) =>
                              updateItemRow(index, "quantity", e.target.value)
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            className="inline-table-input rate-input"
                            value={row.unit_rate}
                            onChange={(e) =>
                              updateItemRow(index, "unit_rate", e.target.value)
                            }
                          />
                        </td>
                        <td>
                          {formatPKR(
                            Number(row.quantity || 0) * Number(row.unit_rate || 0)
                          )}
                        </td>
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
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="purchase-summary">
            <strong>Total: {formatPKR(totalAmount)}</strong>
            <strong>Balance: {formatPKR(totalAmount - Number(paidAmount || 0))}</strong>
          </div>

          <button className="submit-btn" type="submit" disabled={loading || scanningOcr}>
            {loading ? "Saving..." : "Create Purchase"}
          </button>
        </form>
      </div>

      <div className="table-card">
        <h3>Purchase List</h3>

        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Vendor</th>
              <th>Total</th>
              <th>Paid</th>
              <th>Balance</th>
            </tr>
          </thead>

          <tbody>
            {fetching ? (
              <tr>
                <td colSpan="5" className="empty-cell">
                  Loading purchases...
                </td>
              </tr>
            ) : purchases.length === 0 ? (
              <tr>
                <td colSpan="5" className="empty-cell">
                  No purchases found
                </td>
              </tr>
            ) : (
              purchases.map((purchase) => (
                <tr key={purchase.id}>
                  <td>{purchase.id}</td>
                  <td>{getVendorName(purchase)}</td>
                  <td>{formatPKR(purchase.total_amount)}</td>
                  <td>{formatPKR(purchase.paid_amount)}</td>
                  <td>{formatPKR(purchase.balance_amount)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default Purchases;
