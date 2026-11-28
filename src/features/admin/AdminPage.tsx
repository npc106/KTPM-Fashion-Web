import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAccessToken } from "../auth/auth.api";
import type { AuthSession } from "../auth/auth.types";
import {
  createAdminProductApi,
  type AdminVariantInput,
  uploadProductImageApi,
  fetchAdminOrders,
  fetchAdminProducts,
  fetchAdminReviews,
  moderateAdminReviewApi,
  updateAdminOrderStatusApi,
  updateAdminProductApi,
  updateAdminProductStatusApi,
  type OrderRecord,
  type OrderStatus,
  type ProductCategory,
  type ProductItem,
  type ProductReview,
  type ReviewStatus,
} from "../catalog/catalog.api";

interface AdminStats {
  totalUsers: number;
  customers: number;
  admins: number;
  latestUsers: AuthSession["user"][];
}

interface AdminPageProps {
  user: AuthSession["user"];
  onLogout: () => void;
}

type AdminTab = "orders" | "products" | "reviews" | "users";

function formatPrice(price: number, locale: "vi" | "en") {
  return new Intl.NumberFormat(locale === "en" ? "en-US" : "vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(price);
}

function formatDate(iso: string, locale: "vi" | "en") {
  try {
    return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

const VARIANT_DEFAULT_STOCK = 25;

/** Comma-separated input -> unique, trimmed, non-empty labels. */
function splitList(input: string): string[] {
  return Array.from(
    new Set(
      input
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

function stockKey(size: string, color: string): string {
  return `${size}\u0000${color}`;
}

function AdminPage({ user, onLogout }: AdminPageProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === "en" ? "en" : "vi";

  const [activeTab, setActiveTab] = useState<AdminTab>("orders");
  const [stats, setStats] = useState<AdminStats>();
  const [users, setUsers] = useState<AuthSession["user"][]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [error, setError] = useState<string>();
  const [statusMessage, setStatusMessage] = useState<string>();

  // Order management filter & status draft
  const [orderFilter, setOrderFilter] = useState<OrderStatus | "ALL">("ALL");
  const [draftOrderStatuses, setDraftOrderStatuses] = useState<
    Record<string, OrderStatus>
  >({});
  const [selectedAdminOrder, setSelectedAdminOrder] =
    useState<OrderRecord | null>(null);
  const [userSearchQuery, setUserSearchQuery] = useState("");
  const [productSearchQuery, setProductSearchQuery] = useState("");

  // Product CRUD form state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [nameVi, setNameVi] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [descriptionVi, setDescriptionVi] = useState("");
  const [descriptionEn, setDescriptionEn] = useState("");
  const [category, setCategory] = useState<ProductCategory>("CLOTHING");
  const [price, setPrice] = useState(450000);
  const [stockGrid, setStockGrid] = useState<Record<string, number>>({});
  const [imageUrl, setImageUrl] = useState("");
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageError, setImageError] = useState<string>();
  const [sizesInput, setSizesInput] = useState("S, M, L");
  const [colorsInput, setColorsInput] = useState("Đen, Be");
  const sizeList = splitList(sizesInput);
  const colorList = splitList(colorsInput);

  function stockFor(size: string, color: string): number {
    return stockGrid[stockKey(size, color)] ?? VARIANT_DEFAULT_STOCK;
  }

  function flashMessage(msg: string) {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((cur) => (cur === msg ? undefined : cur));
    }, 3000);
  }

  function toggleLanguage() {
    const next = locale === "vi" ? "en" : "vi";
    void i18n.changeLanguage(next);
    localStorage.setItem("language", next);
    document.documentElement.lang = next;
  }

  useEffect(() => {
    const headers = { Authorization: `Bearer ${getAccessToken() ?? ""}` };
    void Promise.all([
      fetch("/api/admin/stats", { headers }),
      fetch("/api/admin/users", { headers }),
      fetchAdminProducts(),
      fetchAdminOrders(),
      fetchAdminReviews(),
    ])
      .then(
        async ([
          statsResponse,
          usersResponse,
          loadedProducts,
          loadedOrders,
          loadedReviews,
        ]) => {
          if (!statsResponse.ok || !usersResponse.ok) {
            throw new Error("Unable to load admin data");
          }
          const nextStats = (await statsResponse.json()) as AdminStats;
          const nextUsers = (
            (await usersResponse.json()) as {
              users: AuthSession["user"][];
            }
          ).users;
          setStats(nextStats);
          setUsers(nextUsers);
          setProducts(loadedProducts);
          setOrders(loadedOrders);
          const initialDrafts: Record<string, OrderStatus> = {};
          for (const ord of loadedOrders) {
            initialDrafts[ord.id] = ord.status;
          }
          setDraftOrderStatuses(initialDrafts);
          setReviews(loadedReviews);
        },
      )
      .catch(() => setError(t("adminLoadError")));
  }, [t]);

  async function toggleUserStatus(target: AuthSession["user"]) {
    const nextStatus = target.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    const response = await fetch(`/api/admin/users/${target.id}/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getAccessToken() ?? ""}`,
      },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!response.ok) {
      setError(t("adminUpdateError"));
      return;
    }
    setUsers((current) =>
      current.map((item) =>
        item.id === target.id ? { ...item, status: nextStatus } : item,
      ),
    );
  }

  async function toggleUserRole(target: AuthSession["user"]) {
    const nextRole = target.role === "ADMIN" ? "CUSTOMER" : "ADMIN";
    const response = await fetch(`/api/admin/users/${target.id}/role`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getAccessToken() ?? ""}`,
      },
      body: JSON.stringify({ role: nextRole }),
    });
    if (!response.ok) {
      setError(t("adminUpdateError"));
      return;
    }
    setUsers((current) =>
      current.map((item) =>
        item.id === target.id ? { ...item, role: nextRole } : item,
      ),
    );
  }

  function startEditProduct(p: ProductItem) {
    setEditingProductId(p.id);
    setNameVi(p.name.vi);
    setNameEn(p.name.en);
    setDescriptionVi(p.description.vi);
    setDescriptionEn(p.description.en);
    setCategory(p.category);
    setPrice(p.price);
    setImageUrl(p.image ?? "");
    setImageError(undefined);
    setSizesInput(p.sizes.join(", "));
    setColorsInput(p.colors.join(", "));
    // Keep each size+colour line's own stock; nothing is averaged.
    const grid: Record<string, number> = {};
    for (const v of p.variants ?? []) {
      grid[stockKey(v.size, v.color)] = v.stockQuantity;
    }
    setStockGrid(grid);
  }

  function resetProductForm() {
    setEditingProductId(null);
    setNameVi("");
    setNameEn("");
    setDescriptionVi("");
    setDescriptionEn("");
    setCategory("CLOTHING");
    setPrice(450000);
    setStockGrid({});
    setImageUrl("");
    setImageError(undefined);
    setSizesInput("S, M, L");
    setColorsInput("Đen, Be");
  }

  async function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow picking the same file again later
    if (!file) return;
    setImageError(undefined);
    setIsUploadingImage(true);
    try {
      setImageUrl(await uploadProductImageApi(file));
    } catch {
      setImageError(
        locale === "en"
          ? "Could not upload the image. Use JPEG, PNG or WebP, up to 5 MB."
          : "Không tải được ảnh. Dùng JPEG, PNG hoặc WebP, tối đa 5 MB.",
      );
    } finally {
      setIsUploadingImage(false);
    }
  }

  async function handleSaveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    const variants: AdminVariantInput[] = sizeList.flatMap((size) =>
      colorList.map((color) => ({
        size,
        color,
        stockQuantity: stockFor(size, color),
      })),
    );
    if (variants.length === 0) {
      setError(
        locale === "en"
          ? "Enter at least one size and one colour."
          : "Cần nhập ít nhất một size và một màu.",
      );
      return;
    }

    try {
      if (editingProductId) {
        const updated = await updateAdminProductApi(editingProductId, {
          image: imageUrl || undefined,
          nameVi,
          nameEn,
          descriptionVi,
          descriptionEn,
          category,
          price: Number(price),
          variants,
        });
        setProducts((prev) =>
          prev.map((p) => (p.id === editingProductId ? updated : p)),
        );
        flashMessage(
          locale === "en" ? "Product updated." : "Đã cập nhật sản phẩm.",
        );
      } else {
        const created = await createAdminProductApi({
          image: imageUrl || undefined,
          nameVi,
          nameEn,
          descriptionVi,
          descriptionEn,
          category,
          price: Number(price),
          variants,
        });
        setProducts((prev) => [created, ...prev]);
        flashMessage(
          locale === "en" ? "Product created." : "Đã thêm sản phẩm mới.",
        );
      }
      resetProductForm();
    } catch {
      setError(t("adminUpdateError"));
    }
  }

  async function handleToggleProductStatus(product: ProductItem) {
    const nextStatus = product.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    try {
      const updated = await updateAdminProductStatusApi(product.id, nextStatus);
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? updated : p)),
      );
    } catch {
      setError(t("adminUpdateError"));
    }
  }

  async function handleSaveOrderStatus(order: OrderRecord) {
    const targetStatus = draftOrderStatuses[order.id] ?? order.status;
    if (targetStatus === order.status) return;
    setError(undefined);
    try {
      const updated = await updateAdminOrderStatusApi(order.id, targetStatus);
      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? updated : o)),
      );
      setDraftOrderStatuses((prev) => ({
        ...prev,
        [order.id]: updated.status,
      }));
      flashMessage(
        locale === "en"
          ? `Order ${order.orderCode} updated to ${updated.status}`
          : `Đã cập nhật đơn ${order.orderCode}`,
      );
    } catch (err) {
      const msg = (err as { message?: string }).message;
      setError(msg ?? t("adminUpdateError"));
    }
  }

  async function handleToggleReviewStatus(review: ProductReview) {
    const nextStatus: ReviewStatus =
      review.status === "VISIBLE" ? "HIDDEN" : "VISIBLE";
    try {
      const updated = await moderateAdminReviewApi(review.id, nextStatus);
      setReviews((prev) =>
        prev.map((r) =>
          r.id === review.id ? { ...r, status: updated.status } : r,
        ),
      );
    } catch {
      setError(t("adminUpdateError"));
    }
  }

  const totalOrdersCount = orders.length;
  const pendingOrdersCount = orders.filter(
    (o) => o.status === "PENDING",
  ).length;
  const shippingOrdersCount = orders.filter(
    (o) => o.status === "SHIPPING",
  ).length;
  const completedOrdersCount = orders.filter(
    (o) => o.status === "COMPLETED",
  ).length;
  const cancelledOrdersCount = orders.filter(
    (o) => o.status === "CANCELLED",
  ).length;
  const completedRevenue = orders
    .filter((o) => o.status === "COMPLETED")
    .reduce((sum, o) => sum + o.subtotal, 0);

  const filteredOrders =
    orderFilter === "ALL"
      ? orders
      : orders.filter((o) => o.status === orderFilter);

  function statusLabel(status: OrderStatus) {
    return {
      PENDING: t("orderPending"),
      SHIPPING: t("orderShipping"),
      COMPLETED: t("orderCompleted"),
      CANCELLED: t("orderCancelled"),
    }[status];
  }

  return (
    <main className="admin-shell">
      <header className="admin-header-bar">
        <div>
          <p className="eyebrow">{t("adminEyebrow")}</p>
          <h1>{t("adminTitle")}</h1>
          <p className="admin-welcome">
            {user.fullName} · {user.email}
          </p>
        </div>
        <div className="admin-header-actions">
          <button
            className="language-switch"
            type="button"
            onClick={toggleLanguage}
          >
            <b>{locale === "vi" ? "VI" : "EN"}</b>
            <span>{locale === "vi" ? "EN" : "VI"}</span>
          </button>
          <button className="outline-button" type="button" onClick={onLogout}>
            {t("logout")}
          </button>
        </div>
      </header>

      <nav className="admin-tabs">
        <button
          type="button"
          className={activeTab === "orders" ? "active" : ""}
          onClick={() => setActiveTab("orders")}
        >
          {t("adminTabOrders")} ({orders.length})
        </button>
        <button
          type="button"
          className={activeTab === "products" ? "active" : ""}
          onClick={() => setActiveTab("products")}
        >
          {t("adminTabProducts")} ({products.length})
        </button>
        <button
          type="button"
          className={activeTab === "reviews" ? "active" : ""}
          onClick={() => setActiveTab("reviews")}
        >
          {t("adminTabReviews")} ({reviews.length})
        </button>
        <button
          type="button"
          className={activeTab === "users" ? "active" : ""}
          onClick={() => setActiveTab("users")}
        >
          {t("adminTabOverview")} ({users.length})
        </button>
      </nav>

      {error && (
        <p className="feedback error admin-feedback-banner">{error}</p>
      )}
      {statusMessage && (
        <p className="feedback success admin-feedback-banner">
          {statusMessage}
        </p>
      )}

      {/* TAB 1: ORDER MANAGEMENT (Matches Screenshot 3) */}
      {activeTab === "orders" && (
        <section className="admin-section-container">
          <h2 className="admin-heading">
            {t("orderManagement")} <span>{t("administrator")}</span>
          </h2>
          <div className="admin-stats">
            <b>
              {t("totalOrders")}
              <strong>{totalOrdersCount}</strong>
            </b>
            <b>
              {t("pendingOrders")}
              <strong>{pendingOrdersCount}</strong>
            </b>
            <b>
              {t("shippingOrders")}
              <strong>{shippingOrdersCount}</strong>
            </b>
            <b>
              {t("completedRevenue")}
              <strong>{formatPrice(completedRevenue, locale)}</strong>
            </b>
          </div>

          <div className="order-filter-pills">
            <button
              type="button"
              className={orderFilter === "ALL" ? "active" : ""}
              onClick={() => setOrderFilter("ALL")}
            >
              {t("allStatuses")} ({totalOrdersCount})
            </button>
            <button
              type="button"
              className={orderFilter === "PENDING" ? "active" : ""}
              onClick={() => setOrderFilter("PENDING")}
            >
              {t("orderPending")} ({pendingOrdersCount})
            </button>
            <button
              type="button"
              className={orderFilter === "SHIPPING" ? "active" : ""}
              onClick={() => setOrderFilter("SHIPPING")}
            >
              {t("orderShipping")} ({shippingOrdersCount})
            </button>
            <button
              type="button"
              className={orderFilter === "COMPLETED" ? "active" : ""}
              onClick={() => setOrderFilter("COMPLETED")}
            >
              {t("orderCompleted")} ({completedOrdersCount})
            </button>
            <button
              type="button"
              className={orderFilter === "CANCELLED" ? "active" : ""}
              onClick={() => setOrderFilter("CANCELLED")}
            >
              {t("orderCancelled")} ({cancelledOrdersCount})
            </button>
          </div>

          <div className="admin-card">
            <div className="admin-orders-table">
              <div className="admin-orders-header">
                <span>{t("orderCodeCol")}</span>
                <span>{t("customerCol")}</span>
                <span>{t("dateCol")}</span>
                <span>{t("totalCol")}</span>
                <span>{t("statusCol")}</span>
                <span>{t("actionCol")}</span>
              </div>
              {filteredOrders.map((ord) => {
                const isTerminal =
                  ord.status === "COMPLETED" || ord.status === "CANCELLED";
                const draft = draftOrderStatuses[ord.id] ?? ord.status;
                return (
                  <div key={ord.id} className="admin-orders-row">
                    <b>{ord.orderCode}</b>
                    <span>{ord.receiverName}</span>
                    <span>{formatDate(ord.createdAt, locale)}</span>
                    <strong>{formatPrice(ord.subtotal, locale)}</strong>
                    <span>
                      <i
                        className={`status-pill status-${ord.status.toLowerCase()}`}
                      >
                        {statusLabel(ord.status)}
                      </i>
                    </span>
                    <div className="admin-order-update-cell">
                      <select
                        disabled={isTerminal}
                        value={draft}
                        onChange={(e) =>
                          setDraftOrderStatuses((prev) => ({
                            ...prev,
                            [ord.id]: e.target.value as OrderStatus,
                          }))
                        }
                      >
                        <option value="PENDING">{t("orderPending")}</option>
                        <option value="SHIPPING">{t("orderShipping")}</option>
                        <option value="COMPLETED">{t("orderCompleted")}</option>
                        <option value="CANCELLED">{t("orderCancelled")}</option>
                      </select>
                      <button
                        type="button"
                        className="save-order-btn"
                        disabled={isTerminal || draft === ord.status}
                        onClick={() => void handleSaveOrderStatus(ord)}
                      >
                        {t("saveStatus")}
                      </button>
                      <button
                        type="button"
                        className="table-action"
                        onClick={() => setSelectedAdminOrder(ord)}
                      >
                        {t("viewOrderItems")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* TAB 2: PRODUCT CRUD MANAGEMENT (ADM-02, ADM-03, ADM-04) */}
      {activeTab === "products" && (
        <section className="admin-section-container">
          <div className="admin-card">
            <h2>
              {editingProductId ? t("editProductTitle") : t("addProductTitle")}
            </h2>
            <form onSubmit={handleSaveProduct} className="admin-product-form">
              <div className="form-grid-2">
                <label>
                  {t("productNameVi")}
                  <input
                    type="text"
                    value={nameVi}
                    onChange={(e) => setNameVi(e.target.value)}
                    required
                  />
                </label>
                <label>
                  {t("productNameEn")}
                  <input
                    type="text"
                    value={nameEn}
                    onChange={(e) => setNameEn(e.target.value)}
                    required
                  />
                </label>
                <label>
                  {t("productDescVi")}
                  <input
                    type="text"
                    value={descriptionVi}
                    onChange={(e) => setDescriptionVi(e.target.value)}
                  />
                </label>
                <label>
                  {t("productDescEn")}
                  <input
                    type="text"
                    value={descriptionEn}
                    onChange={(e) => setDescriptionEn(e.target.value)}
                  />
                </label>
                <label>
                  {t("type")}
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as ProductCategory)
                    }
                  >
                    <option value="NEW">{t("newArrivals")}</option>
                    <option value="CLOTHING">{t("clothing")}</option>
                    <option value="ACCESSORIES">{t("accessories")}</option>
                  </select>
                </label>
                <label>
                  {t("productPriceVnd")}
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={price}
                    onChange={(e) => setPrice(Number(e.target.value))}
                    required
                  />
                </label>
                <label>
                  {t("size")} (S, M, L, XL)
                  <input
                    type="text"
                    value={sizesInput}
                    onChange={(e) => setSizesInput(e.target.value)}
                  />
                </label>
                <label>
                  {t("color")} (Đen, Trắng, Xanh navy, Be, Rêu)
                  <input
                    type="text"
                    value={colorsInput}
                    onChange={(e) => setColorsInput(e.target.value)}
                  />
                </label>
              </div>
              <div className="product-photo-field">
                <p className="variant-stock-title">
                  {locale === "en" ? "Product photo" : "Ảnh sản phẩm"}
                </p>
                <div className="product-photo-row">
                  <div className="product-photo-preview">
                    {imageUrl ? (
                      <img src={imageUrl} alt="" />
                    ) : (
                      <span>{locale === "en" ? "No photo" : "Chưa có ảnh"}</span>
                    )}
                  </div>
                  <div>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) => void handleImageChange(event)}
                      disabled={isUploadingImage}
                    />
                    <p className="variant-stock-empty">
                      {isUploadingImage
                        ? locale === "en"
                          ? "Uploading..."
                          : "Đang tải ảnh..."
                        : locale === "en"
                          ? "JPEG, PNG or WebP, up to 5 MB."
                          : "JPEG, PNG hoặc WebP, tối đa 5 MB."}
                    </p>
                    {imageError && (
                      <p className="field-error">{imageError}</p>
                    )}
                  </div>
                </div>
              </div>
              <div className="variant-stock">
                <p className="variant-stock-title">
                  {locale === "en"
                    ? "Stock per size and colour"
                    : "Tồn kho theo từng size và màu"}
                </p>
                {sizeList.length === 0 || colorList.length === 0 ? (
                  <p className="variant-stock-empty">
                    {locale === "en"
                      ? "Enter at least one size and one colour above."
                      : "Nhập ít nhất một size và một màu ở trên."}
                  </p>
                ) : (
                  <div className="variant-stock-scroll">
                    <table className="variant-stock-table">
                      <thead>
                        <tr>
                          <th>{t("size")} \ {t("color")}</th>
                          {colorList.map((color) => (
                            <th key={color}>{color}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sizeList.map((size) => (
                          <tr key={size}>
                            <th>{size}</th>
                            {colorList.map((color) => (
                              <td key={color}>
                                <input
                                  type="number"
                                  min={0}
                                  aria-label={`${size} / ${color}`}
                                  value={stockFor(size, color)}
                                  onChange={(e) =>
                                    setStockGrid((prev) => ({
                                      ...prev,
                                      [stockKey(size, color)]: Math.max(
                                        0,
                                        Number(e.target.value) || 0,
                                      ),
                                    }))
                                  }
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              <div className="admin-form-actions">
                <button type="submit" className="save-order-btn">
                  {t("saveProduct")}
                </button>
                {editingProductId && (
                  <button
                    type="button"
                    className="table-action"
                    onClick={resetProductForm}
                  >
                    {t("cancelEdit")}
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="admin-card">
            <div className="admin-card-toolbar">
              <h2>
                {t("adminTabProducts")} ({products.length})
              </h2>
              <input
                type="search"
                className="admin-search-input"
                placeholder={t("searchProductsAdminPlaceholder")}
                value={productSearchQuery}
                onChange={(e) => setProductSearchQuery(e.target.value)}
              />
            </div>
            <div className="admin-table">
              {products
                .filter((p) => {
                  const q = productSearchQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    p.name.vi.toLowerCase().includes(q) ||
                    p.name.en.toLowerCase().includes(q) ||
                    p.category.toLowerCase().includes(q)
                  );
                })
                .map((p) => (
                  <div className="admin-product-row" key={p.id}>
                    <div>
                      <strong>{p.name.vi}</strong>
                      <small className="product-sub-en">{p.name.en}</small>
                    </div>
                    <span>{p.category}</span>
                    <strong>{formatPrice(p.price, locale)}</strong>
                    <span>
                      {t("quantity")}: {p.totalStock ?? 0}
                    </span>
                    <span
                      className={`status-pill ${
                        p.status === "INACTIVE"
                          ? "status-cancelled"
                          : "status-completed"
                      }`}
                    >
                      {p.status === "INACTIVE"
                        ? t("statusInactive")
                        : t("statusActive")}
                    </span>
                    <div className="admin-row-buttons">
                      <button
                        type="button"
                        className="table-action"
                        onClick={() => startEditProduct(p)}
                      >
                        {t("editAction")}
                      </button>
                      <button
                        type="button"
                        className="table-action"
                        onClick={() => void handleToggleProductStatus(p)}
                      >
                        {p.status === "INACTIVE"
                          ? t("activateProduct")
                          : t("hideProduct")}
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: REVIEW MODERATION (ADM-09) */}
      {activeTab === "reviews" && (
        <section className="admin-section-container">
          <div className="admin-card">
            <h2>{t("adminTabReviews")}</h2>
            <div className="admin-table">
              {reviews.map((r) => (
                <div className="admin-review-row" key={r.id}>
                  <div>
                    <strong>
                      {r.productName ? r.productName[locale] : r.productId}
                    </strong>
                    <p className="admin-review-comment">“{r.comment}”</p>
                    <small>
                      {r.customerName} · {formatDate(r.createdAt, locale)}
                    </small>
                  </div>
                  <span className="stars-gold">
                    {"★".repeat(r.rating)}
                    {"☆".repeat(5 - r.rating)}
                  </span>
                  <span
                    className={`status-pill ${
                      r.status === "VISIBLE"
                        ? "status-completed"
                        : "status-cancelled"
                    }`}
                  >
                    {r.status === "VISIBLE"
                      ? t("reviewVisible")
                      : t("reviewHidden")}
                  </span>
                  <button
                    type="button"
                    className="table-action"
                    onClick={() => void handleToggleReviewStatus(r)}
                  >
                    {r.status === "VISIBLE"
                      ? t("hideReview")
                      : t("showReview")}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: USER MANAGEMENT (ADM-07) */}
      {activeTab === "users" && (
        <section className="admin-section-container">
          {!stats && !error && (
            <p className="admin-loading">{t("adminLoading")}</p>
          )}
          {stats && (
            <>
              <section
                className="admin-metrics"
                aria-label={t("adminMetrics")}
              >
                <article>
                  <strong>{stats.totalUsers}</strong>
                  <span>{t("totalUsers")}</span>
                </article>
                <article>
                  <strong>{stats.customers}</strong>
                  <span>{t("customers")}</span>
                </article>
                <article>
                  <strong>{stats.admins}</strong>
                  <span>{t("admins")}</span>
                </article>
              </section>
              <section className="admin-card">
                <div className="admin-card-toolbar">
                  <h2>{t("latestUsers")}</h2>
                  <input
                    type="search"
                    className="admin-search-input"
                    placeholder={t("searchUsersPlaceholder")}
                    value={userSearchQuery}
                    onChange={(e) => setUserSearchQuery(e.target.value)}
                  />
                </div>
                <div className="admin-table">
                  {users
                    .filter((u) => {
                      const q = userSearchQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        u.fullName.toLowerCase().includes(q) ||
                        u.email.toLowerCase().includes(q) ||
                        u.phone.toLowerCase().includes(q)
                      );
                    })
                    .map((latestUser) => (
                      <div className="admin-row" key={latestUser.id}>
                        <span>
                          <strong>{latestUser.fullName}</strong>
                        </span>
                        <span>{latestUser.email}</span>
                        <span>{latestUser.phone}</span>
                        <span>
                          <i
                            className={`status-pill ${
                              latestUser.role === "ADMIN"
                                ? "status-shipping"
                                : "status-completed"
                            }`}
                          >
                            {latestUser.role}
                          </i>{" "}
                          <b>{latestUser.status}</b>
                        </span>
                        <div className="admin-row-buttons">
                          <button
                            className="table-action"
                            type="button"
                            disabled={latestUser.id === user.id}
                            onClick={() => void toggleUserRole(latestUser)}
                          >
                            {latestUser.role === "ADMIN"
                              ? t("demoteToCustomer")
                              : t("promoteToAdmin")}
                          </button>
                          <button
                            className="table-action"
                            type="button"
                            disabled={latestUser.id === user.id}
                            onClick={() => void toggleUserStatus(latestUser)}
                          >
                            {latestUser.status === "ACTIVE"
                              ? t("suspendUser")
                              : t("activateUser")}
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </section>
            </>
          )}
        </section>
      )}
      {selectedAdminOrder && (
        <div
          className="modal-backdrop"
          onClick={() => setSelectedAdminOrder(null)}
        >
          <div
            className="checkout-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="checkout-modal-header">
              <h2>
                {t("orderDetailTitle", {
                  code: selectedAdminOrder.orderCode,
                })}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedAdminOrder(null)}
              >
                ✕
              </button>
            </div>
            <div className="order-detail-body">
              <p>
                <strong>{t("orderReceiver")}:</strong>{" "}
                {selectedAdminOrder.receiverName} ·{" "}
                {selectedAdminOrder.receiverPhone}
              </p>
              <p>
                <strong>{t("orderAddress")}:</strong>{" "}
                {selectedAdminOrder.shippingAddress}
              </p>
              <p>
                <strong>{t("orderDate")}:</strong>{" "}
                {formatDate(selectedAdminOrder.createdAt, locale)}
              </p>
              <div className="order-detail-items">
                {selectedAdminOrder.items.map((item) => (
                  <div key={item.id} className="order-detail-item-row">
                    <div>
                      <b>{item.productNameSnapshot}</b>
                      <small>
                        {t("size")} {item.size} · {item.color} × {item.quantity}
                      </small>
                    </div>
                    <strong>
                      {formatPrice(item.unitPrice * item.quantity, locale)}
                    </strong>
                  </div>
                ))}
              </div>
              <div className="checkout-summary-row">
                <span>{t("totalCol")}</span>
                <strong>
                  {formatPrice(selectedAdminOrder.subtotal, locale)}
                </strong>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default AdminPage;
