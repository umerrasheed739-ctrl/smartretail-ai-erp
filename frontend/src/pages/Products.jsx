import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "../api/api";
import { useToast } from "../context/ToastContext";
import ConfirmModal from "../components/ConfirmModal";
import "./Products.css";

function Products() {
  const [products, setProducts] = useState([]);
  const [formData, setFormData] = useState({
    product_name: "",
    packaging_size: "",
    category: "",
    current_stock: "",
    min_stock_alert: "",
  });
  const [fetching, setFetching] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const { showSuccess, showError } = useToast();

  const getProductsArray = (data) => {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.products)) return data.products;
    if (Array.isArray(data.data)) return data.data;
    if (Array.isArray(data.result)) return data.result;
    return [];
  };

  const fetchProducts = async () => {
    setFetching(true);
    try {
      const response = await api.get("/products");
      setProducts(getProductsArray(response.data));
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to load products"));
      setProducts([]);
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const currentStock = Number(formData.current_stock || 0);
    const minAlert = Number(formData.min_stock_alert === "" ? 5 : formData.min_stock_alert);

    if (currentStock < 0 || minAlert < 0) {
      showError("Stock values cannot be negative");
      return;
    }

    setSaving(true);
    try {
      await api.post("/products", {
        product_name: formData.product_name,
        packaging_size: formData.packaging_size,
        category: formData.category,
        current_stock: currentStock,
        min_stock_alert: minAlert,
      });

      setFormData({
        product_name: "",
        packaging_size: "",
        category: "",
        current_stock: "",
        min_stock_alert: "",
      });

      showSuccess("Product added successfully");
      await fetchProducts();
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to add product"));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/products/${deleteTarget.id}`);
      showSuccess(`Product "${deleteTarget.product_name}" deleted successfully`);
      setDeleteTarget(null);
      await fetchProducts();
    } catch (err) {
      showError(extractErrorMessage(err, "Failed to delete product"));
    } finally {
      setDeleting(false);
    }
  };

  const productsList = Array.isArray(products) ? products : [];

  return (
    <div className="products-page">
      <div className="page-header">
        <div>
          <h2>Products & Stock</h2>
          <p>Manage paint products, packaging and stock alerts</p>
        </div>
      </div>

      <div className="product-form-card">
        <h3>Add New Product</h3>

        <form onSubmit={handleSubmit} className="product-form">
          <input
            type="text"
            name="product_name"
            placeholder="Product name"
            value={formData.product_name}
            onChange={handleChange}
            required
          />

          <input
            type="text"
            name="packaging_size"
            placeholder="Packaging size e.g. 1 Liter"
            value={formData.packaging_size}
            onChange={handleChange}
            required
          />

          <input
            type="text"
            name="category"
            placeholder="Category e.g. Oil, Paint"
            value={formData.category}
            onChange={handleChange}
          />

          <input
            type="number"
            min="0"
            name="current_stock"
            placeholder="Current stock"
            value={formData.current_stock}
            onChange={handleChange}
          />

          <input
            type="number"
            min="0"
            name="min_stock_alert"
            placeholder="Min stock alert (default 5)"
            value={formData.min_stock_alert}
            onChange={handleChange}
          />

          <button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Add Product"}
          </button>
        </form>
      </div>

      <div className="table-card">
        <h3>Product List</h3>

        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Product</th>
              <th>Packaging</th>
              <th>Category</th>
              <th>Stock</th>
              <th>Min Alert</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>

          <tbody>
            {fetching ? (
              <tr>
                <td colSpan="8" className="empty-cell">
                  Loading products...
                </td>
              </tr>
            ) : productsList.length === 0 ? (
              <tr>
                <td colSpan="8" className="empty-cell">
                  No products found
                </td>
              </tr>
            ) : (
              productsList.map((product) => {
                const currentStock = Number(product.current_stock || 0);
                const minStockAlert = Number(product.min_stock_alert || 0);
                const isLowStock = currentStock <= minStockAlert;

                return (
                  <tr key={product.id}>
                    <td>{product.id}</td>
                    <td>{product.product_name}</td>
                    <td>{product.packaging_size || "-"}</td>
                    <td>{product.category || "-"}</td>
                    <td>{currentStock}</td>
                    <td>{minStockAlert}</td>
                    <td>
                      <span
                        className={
                          isLowStock ? "status-badge low" : "status-badge good"
                        }
                      >
                        {isLowStock ? "Low Stock" : "In Stock"}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="delete-btn"
                        onClick={() => setDeleteTarget(product)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Product"
        message={`Are you sure you want to delete product "${deleteTarget?.product_name || ""}"? This action cannot be undone.`}
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default Products;
