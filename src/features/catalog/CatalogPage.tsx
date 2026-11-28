import { FormEvent, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  changeMyPasswordApi,
  updateMyProfileApi,
} from "../auth/auth.api";
import type { AuthSession } from "../auth/auth.types";
import { isValidPhone } from "../auth/contact.rules";
import {
  addCartItemApi,
  cancelCustomerOrderApi,
  createOrderApi,
  fetchCart,
  fetchCustomerOrders,
  fetchNotifications,
  fetchProductReviews,
  fetchProducts,
  markAllNotificationsReadApi,
  submitProductReview,
  updateCartItemApi,
  type AppNotification,
  type EligibleOrderForReview,
  type OrderRecord,
  type ProductCategory,
  type ProductItem,
  type ProductReview,
  type ServerCart,
} from "./catalog.api";

interface CartItem {
  id?: string;
  product: ProductItem;
  quantity: number;
  size: string;
  color: string;
}

interface CatalogPageProps {
  /** Undefined when browsing as a guest. */
  user?: AuthSession["user"];
  onUserUpdated?: (user: AuthSession["user"]) => void;
  onLogout?: () => void;
  /** Called when a guest tries an action that needs an account. */
  onRequireLogin?: () => void;
}

type Screen = "products" | "detail" | "orders" | "profile";
type PriceFilter = "ALL" | "UNDER_300" | "300_TO_600" | "OVER_600";
type SortOption = "NEWEST" | "PRICE_ASC" | "PRICE_DESC";

const categoryKeys: Array<ProductCategory | "ALL"> = [
  "ALL",
  "NEW",
  "CLOTHING",
  "ACCESSORIES",
];

const COLOR_OPTIONS: Array<{
  key: string;
  vi: string;
  en: string;
  hex: string;
}> = [
  { key: "Đen", vi: "Đen", en: "Black", hex: "#172033" },
  { key: "Trắng", vi: "Trắng", en: "White", hex: "#ffffff" },
  { key: "Xanh navy", vi: "Xanh navy", en: "Navy", hex: "#274994" },
  { key: "Be", vi: "Be", en: "Beige", hex: "#dacaae" },
  { key: "Rêu", vi: "Rêu", en: "Olive", hex: "#627d3d" },
];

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

function renderStars(rating: number) {
  const rounded = Math.round(rating);
  return "★".repeat(Math.max(0, Math.min(5, rounded))) +
    "☆".repeat(Math.max(0, 5 - Math.max(0, Math.min(5, rounded))));
}

function ProductVisual({
  product,
  locale = "vi",
}: {
  product: ProductItem;
  locale?: "vi" | "en";
}) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const symbol =
    product.category === "ACCESSORIES"
      ? "▱"
      : product.id.includes("trousers") || product.id.includes("1105")
        ? "♧"
        : "♢";
  if (product.image && product.image !== failedUrl) {
    return (
      <div
        className={`product-visual visual-${product.category.toLowerCase()} has-photo`}
      >
        <img
          src={product.image}
          alt={product.name[locale]}
          loading="lazy"
          onError={() => setFailedUrl(product.image)}
        />
      </div>
    );
  }
  return (
    <div
      className={`product-visual visual-${product.category.toLowerCase()}`}
      aria-label={product.name[locale]}
    >
      {symbol}
    </div>
  );
}

function CatalogPage({
  user,
  onUserUpdated,
  onLogout,
  onRequireLogin,
}: CatalogPageProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === "en" ? "en" : "vi";
  const isGuest = !user;

  /** Sends a guest to the login form with a hint; no-op for signed-in users. */
  function promptLogin() {
    showToast(t("loginToContinue"));
    onRequireLogin?.();
  }

  /** Runs `action` only for signed-in users; guests are sent to the login form. */
  function ifSignedIn(action: () => void) {
    if (isGuest) {
      promptLogin();
      return;
    }
    action();
  }

  const [screen, setScreen] = useState<Screen>("products");
  const [catalogProducts, setCatalogProducts] = useState<ProductItem[]>([]);

  // User Profile & Change Password states (FR-12, FR-13)
  const [profileName, setProfileName] = useState(user?.fullName ?? "");
  const [profilePhone, setProfilePhone] = useState(user?.phone ?? "");
  const [profileFeedback, setProfileFeedback] = useState<{
    type: "success" | "error";
    text: string;
  }>();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: "success" | "error";
    text: string;
  }>();

  // Search & Filter states (FR-04)
  const [query, setQuery] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<
    ProductCategory[]
  >([]);
  const [priceFilter, setPriceFilter] = useState<PriceFilter>("ALL");
  const [selectedFilterSize, setSelectedFilterSize] = useState<string | null>(
    null,
  );
  const [selectedFilterColor, setSelectedFilterColor] = useState<string | null>(
    null,
  );
  const [sortBy, setSortBy] = useState<SortOption>("NEWEST");

  // Product detail & Cart states
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<ProductItem>();
  const [selectedSize, setSelectedSize] = useState("M");
  const [selectedColor, setSelectedColor] = useState("Đen");
  const [quantity, setQuantity] = useState(1);
  const [showCart, setShowCart] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string>();

  // Reviews states (FR-05)
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [eligibleOrders, setEligibleOrders] = useState<
    EligibleOrderForReview[]
  >([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [selectedReviewOrderId, setSelectedReviewOrderId] = useState("");
  const [reviewFeedback, setReviewFeedback] = useState<{
    type: "success" | "error";
    text: string;
  }>();
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  // Orders & Notifications states (FR-08, FR-09, FR-10, FR-11)
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [selectedOrderDetail, setSelectedOrderDetail] =
    useState<OrderRecord | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);

  // Checkout form states
  const [receiverName, setReceiverName] = useState(user?.fullName ?? "");
  const [receiverPhone, setReceiverPhone] = useState(user?.phone ?? "");
  const [shippingAddress, setShippingAddress] = useState("");
  const [checkoutError, setCheckoutError] = useState<string>();
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);

  function showToast(msg: string) {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((current) => (current === msg ? undefined : current));
    }, 3500);
  }

  function syncServerCartToLocal(
    serverCart: ServerCart,
    productsList: ProductItem[],
  ) {
    const mapped: CartItem[] = serverCart.items.map((item) => {
      const found = productsList.find((p) => p.id === item.productId);
      const fallbackProduct: ProductItem = found ?? {
        id: item.productId,
        category: "CLOTHING",
        name: {
          vi: item.productNameSnapshot,
          en: item.productNameSnapshot,
        },
        description: { vi: "", en: "" },
        price: item.unitPrice,
        image: "",
        colors: [item.color],
        sizes: [item.size],
      };
      return {
        id: item.id,
        product: fallbackProduct,
        quantity: item.quantity,
        size: item.size,
        color: item.color,
      };
    });
    setCart(mapped);
  }

  useEffect(() => {
    void (async () => {
      const loadedProducts = await fetchProducts();
      setCatalogProducts(loadedProducts);
      // Guests only see the public catalog; cart/orders/notifications need an account.
      if (!user) return;
      try {
        const [serverCart, customerOrders, userNotifs] = await Promise.all([
          fetchCart(),
          fetchCustomerOrders(),
          fetchNotifications(),
        ]);
        syncServerCartToLocal(serverCart, loadedProducts);
        setOrders(customerOrders);
        setNotifications(userNotifs);
      } catch {
        // Offline or mock fallback
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedProduct) return;
    setReviewFeedback(undefined);
    void fetchProductReviews(selectedProduct.id)
      .then((res) => {
        setReviews(res.reviews);
        setEligibleOrders(res.eligibleOrders);
        setSelectedReviewOrderId(res.eligibleOrders[0]?.orderId ?? "");
      })
      .catch(() => {
        setReviews([]);
        setEligibleOrders([]);
      });
  }, [selectedProduct]);

  const filteredProducts = useMemo(() => {
    const filtered = catalogProducts.filter((product) => {
      const name = product.name[locale].toLowerCase();
      const desc = product.description[locale].toLowerCase();
      const q = query.trim().toLowerCase();
      const matchesQuery = !q || name.includes(q) || desc.includes(q);

      const matchesCategory =
        selectedCategories.length === 0 ||
        selectedCategories.includes(product.category);

      const matchesPrice =
        priceFilter === "ALL" ||
        (priceFilter === "UNDER_300" && product.price < 300000) ||
        (priceFilter === "300_TO_600" &&
          product.price >= 300000 &&
          product.price <= 600000) ||
        (priceFilter === "OVER_600" && product.price > 600000);

      const matchesSize =
        !selectedFilterSize || product.sizes.includes(selectedFilterSize);

      const matchesColor =
        !selectedFilterColor ||
        product.colors.some(
          (c) => c.toLowerCase() === selectedFilterColor.toLowerCase(),
        );

      return (
        matchesQuery &&
        matchesCategory &&
        matchesPrice &&
        matchesSize &&
        matchesColor
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "PRICE_ASC") return a.price - b.price;
      if (sortBy === "PRICE_DESC") return b.price - a.price;
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
  }, [
    catalogProducts,
    locale,
    query,
    selectedCategories,
    priceFilter,
    selectedFilterSize,
    selectedFilterColor,
    sortBy,
  ]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.reduce(
    (sum, item) => sum + item.quantity * item.product.price,
    0,
  );
  const unreadNotifCount = notifications.filter((n) => !n.readAt).length;

  function categoryLabel(value: ProductCategory | "ALL") {
    return {
      ALL: t("allProducts"),
      NEW: t("newArrivals"),
      CLOTHING: t("clothing"),
      ACCESSORIES: t("accessories"),
    }[value];
  }

  function colorDisplayLabel(colorVi: string) {
    const found = COLOR_OPTIONS.find(
      (c) => c.key.toLowerCase() === colorVi.toLowerCase(),
    );
    if (!found) return colorVi;
    return locale === "en" ? found.en : found.vi;
  }

  function toggleCategoryFilter(value: ProductCategory) {
    setSelectedCategories((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
  }

  function clearAllFilters() {
    setQuery("");
    setSelectedCategories([]);
    setPriceFilter("ALL");
    setSelectedFilterSize(null);
    setSelectedFilterColor(null);
    setSortBy("NEWEST");
  }

  function openProduct(product: ProductItem) {
    setSelectedProduct(product);
    setSelectedSize(
      product.sizes.includes("M") ? "M" : (product.sizes[0] ?? "M"),
    );
    setSelectedColor(product.colors[0] ?? "Đen");
    setQuantity(1);
    setScreen("detail");
  }

  async function addToCart(
    product: ProductItem,
    amount = quantity,
    size = selectedSize,
    color = selectedColor,
  ) {
    if (isGuest) {
      promptLogin();
      return;
    }
    try {
      const updatedCart = await addCartItemApi({
        productId: product.id,
        size,
        color,
        quantity: amount,
      });
      syncServerCartToLocal(updatedCart, catalogProducts);
    } catch {
      setCart((current) => {
        const existing = current.find(
          (item) =>
            item.product.id === product.id &&
            item.size === size &&
            item.color === color,
        );
        if (existing) {
          return current.map((item) =>
            item === existing
              ? { ...item, quantity: item.quantity + amount }
              : item,
          );
        }
        return [...current, { product, quantity: amount, size, color }];
      });
    }
    showToast(t("productAdded"));
  }

  function toggleLanguage() {
    const next = locale === "vi" ? "en" : "vi";
    void i18n.changeLanguage(next);
    localStorage.setItem("language", next);
    document.documentElement.lang = next;
  }

  async function updateQuantity(index: number, delta: number) {
    const target = cart[index];
    if (!target) return;
    const nextQty = Math.max(0, target.quantity + delta);

    if (target.id) {
      try {
        const updatedCart = await updateCartItemApi(target.id, nextQty);
        syncServerCartToLocal(updatedCart, catalogProducts);
        return;
      } catch {
        // Fallback to local update
      }
    }

    setCart((current) =>
      current
        .map((item, itemIndex) =>
          itemIndex === index ? { ...item, quantity: nextQty } : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }

  async function handleReviewSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProduct) return;
    if (isGuest) {
      promptLogin();
      return;
    }
    if (reviewComment.trim().length < 2) {
      setReviewFeedback({
        type: "error",
        text: t("reviewValidationError"),
      });
      return;
    }

    setIsSubmittingReview(true);
    setReviewFeedback(undefined);
    try {
      const created = await submitProductReview(selectedProduct.id, {
        rating: reviewRating,
        comment: reviewComment.trim(),
        orderId: selectedReviewOrderId || undefined,
      });
      setReviews((prev) => [created, ...prev]);
      setEligibleOrders((prev) =>
        prev.filter((o) => o.orderId !== created.orderId),
      );
      setReviewComment("");
      setReviewRating(5);
      setReviewFeedback({
        type: "success",
        text: t("reviewSubmittedSuccess"),
      });
      const [updatedProducts, updatedNotifs] = await Promise.all([
        fetchProducts(),
        fetchNotifications().catch(() => notifications),
      ]);
      setCatalogProducts(updatedProducts);
      setNotifications(updatedNotifs);
      const refreshedProduct = updatedProducts.find(
        (p) => p.id === selectedProduct.id,
      );
      if (refreshedProduct) setSelectedProduct(refreshedProduct);
    } catch (err) {
      const code = (err as { code?: string }).code;
      setReviewFeedback({
        type: "error",
        text:
          code === "REVIEW_ALREADY_SUBMITTED"
            ? t("reviewAlreadySubmitted")
            : t("reviewIneligibleNote"),
      });
    } finally {
      setIsSubmittingReview(false);
    }
  }

  function openCheckoutModal() {
    if (isGuest) {
      promptLogin();
      return;
    }
    if (cart.length === 0) return;
    setShowCart(false);
    setCheckoutError(undefined);
    setReceiverName((prev) => prev || user?.fullName || "");
    setReceiverPhone((prev) => prev || user?.phone || "");
    setShowCheckoutModal(true);
  }

  async function handlePlaceOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !receiverName.trim() ||
      !isValidPhone(receiverPhone) ||
      !shippingAddress.trim()
    ) {
      setCheckoutError(
        locale === "en"
          ? "Please enter receiver name, a valid phone number (8-15 digits), and shipping address."
          : "Vui lòng nhập đầy đủ họ tên, số điện thoại hợp lệ (8-15 chữ số) và địa chỉ nhận hàng.",
      );
      return;
    }

    setIsPlacingOrder(true);
    setCheckoutError(undefined);
    try {
      const idempotencyKey = `order-${user?.id ?? "guest"}-${Date.now()}`;
      const createdOrder = await createOrderApi({
        receiverName: receiverName.trim(),
        receiverPhone: receiverPhone.trim(),
        shippingAddress: shippingAddress.trim(),
        idempotencyKey,
        items: cart.map((item) => ({
          productId: item.product.id,
          size: item.size,
          color: item.color,
          quantity: item.quantity,
        })),
      });
      setCart([]);
      setOrders((prev) => [createdOrder, ...prev]);
      setShowCheckoutModal(false);
      setScreen("orders");
      showToast(t("orderCreatedSuccess", { code: createdOrder.orderCode }));
      const [updatedProducts, updatedNotifs] = await Promise.all([
        fetchProducts(),
        fetchNotifications().catch(() => notifications),
      ]);
      setCatalogProducts(updatedProducts);
      setNotifications(updatedNotifs);
    } catch (err) {
      const message = (err as { message?: string }).message;
      setCheckoutError(message ?? t("networkError"));
    } finally {
      setIsPlacingOrder(false);
    }
  }

  async function handleCancelOrder(orderId: string) {
    try {
      const updated = await cancelCustomerOrderApi(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      if (selectedOrderDetail?.id === orderId) {
        setSelectedOrderDetail(updated);
      }
      showToast(t("orderCancelledSuccess"));
      const updatedNotifs = await fetchNotifications().catch(
        () => notifications,
      );
      setNotifications(updatedNotifs);
    } catch {
      showToast(t("onlyPendingCanCancel"));
    }
  }

  async function handleOpenNotifications() {
    if (isGuest) {
      promptLogin();
      return;
    }
    setShowNotifications((prev) => !prev);
    if (!showNotifications && unreadNotifCount > 0) {
      await markAllNotificationsReadApi().catch(() => undefined);
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })),
      );
    }
  }

  return (
    <main className="reference-shop">
      <header className="reference-header">
        <div className="reference-header-left">
          <button
            className="reference-logo"
            type="button"
            onClick={() => setScreen("products")}
          >
            <span>♢</span> {t("shopName")}
          </button>
          <nav className="reference-top-nav" aria-label="Main navigation">
            <button
              className={
                screen === "products" || screen === "detail" ? "active" : ""
              }
              type="button"
              onClick={() => setScreen("products")}
            >
              {t("clothingAccessories")}
            </button>
            <button
              className={screen === "orders" ? "active" : ""}
              type="button"
              onClick={() => ifSignedIn(() => setScreen("orders"))}
            >
              {t("myOrders")} ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => ifSignedIn(() => setShowCart(true))}
            >
              {t("cartCount", { count: cartCount })}
            </button>
            <button
              className={screen === "profile" ? "active" : ""}
              type="button"
              onClick={() => ifSignedIn(() => setScreen("profile"))}
            >
              {t("myProfile")}
            </button>
          </nav>
        </div>
        <label className="reference-search">
          <span>⌕</span>
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              if (screen !== "products") setScreen("products");
            }}
            placeholder={t("search")}
          />
        </label>
        <div className="reference-actions">
          <button
            className="language-switch"
            type="button"
            onClick={toggleLanguage}
          >
            <b>{locale === "vi" ? "VI" : "EN"}</b>
            <span>{locale === "vi" ? "EN" : "VI"}</span>
          </button>
          <button
            className="reference-icon"
            type="button"
            onClick={() => void handleOpenNotifications()}
            title={t("notificationsTitle")}
          >
            🔔{unreadNotifCount > 0 && <i>{unreadNotifCount}</i>}
          </button>
          <button
            className="reference-icon"
            type="button"
            onClick={() => ifSignedIn(() => setShowCart(true))}
          >
            ♧<i>{cartCount}</i>
          </button>
          {user ? (
            <>
              <button
                className="profile-icon"
                type="button"
                onClick={() => setScreen("profile")}
                title={user.fullName ?? t("myProfile")}
              >
                ♙
              </button>
              <button
                className="header-logout-btn"
                type="button"
                onClick={onLogout}
              >
                {t("logout")}
              </button>
            </>
          ) : (
            <button
              className="header-logout-btn"
              type="button"
              onClick={() => onRequireLogin?.()}
            >
              {t("login")}
            </button>
          )}
        </div>
      </header>

      {toastMessage && (
        <div className="shop-notice" role="status">
          {toastMessage}
        </div>
      )}

      {showNotifications && (
        <aside className="notifications-popover">
          <div className="notifications-header">
            <strong>{t("notificationsTitle")}</strong>
            <button type="button" onClick={() => setShowNotifications(false)}>
              ✕
            </button>
          </div>
          {notifications.length === 0 ? (
            <p className="notifications-empty">{t("noNotifications")}</p>
          ) : (
            <div className="notifications-list">
              {notifications.slice(0, 8).map((n) => (
                <article key={n.id} className="notification-item">
                  <b>{n.title[locale]}</b>
                  <p>{n.message[locale]}</p>
                  <small>{formatDate(n.createdAt, locale)}</small>
                </article>
              ))}
            </div>
          )}
        </aside>
      )}

      {screen === "products" && (
        <section className="reference-content">
          <div className="reference-breadcrumb">
            {t("home")} / {t("clothingAccessories")}
          </div>
          <div className="reference-title-row">
            <div>
              <h1>{t("clothingAccessories")}</h1>
              <p>{t("showingProducts", { count: filteredProducts.length })}</p>
            </div>
            <label>
              {t("sort")}{" "}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
              >
                <option value="NEWEST">{t("newest")}</option>
                <option value="PRICE_ASC">{t("priceLowToHigh")}</option>
                <option value="PRICE_DESC">{t("priceHighToLow")}</option>
              </select>
            </label>
          </div>
          <div className="catalog-layout">
            <aside className="filter-panel">
              <strong>{t("price")}</strong>
              <label>
                <input
                  type="radio"
                  name="price"
                  checked={priceFilter === "ALL"}
                  onChange={() => setPriceFilter("ALL")}
                />{" "}
                {t("priceAll")}
              </label>
              <label>
                <input
                  type="radio"
                  name="price"
                  checked={priceFilter === "UNDER_300"}
                  onChange={() => setPriceFilter("UNDER_300")}
                />{" "}
                {t("underPrice")}
              </label>
              <label>
                <input
                  type="radio"
                  name="price"
                  checked={priceFilter === "300_TO_600"}
                  onChange={() => setPriceFilter("300_TO_600")}
                />{" "}
                {t("betweenPrice")}
              </label>
              <label>
                <input
                  type="radio"
                  name="price"
                  checked={priceFilter === "OVER_600"}
                  onChange={() => setPriceFilter("OVER_600")}
                />{" "}
                {t("overPrice")}
              </label>

              <strong>{t("size")}</strong>
              <div className="filter-sizes">
                {["S", "M", "L", "XL", "ONE SIZE"].map((size) => (
                  <button
                    className={selectedFilterSize === size ? "active" : ""}
                    type="button"
                    key={size}
                    onClick={() =>
                      setSelectedFilterSize((cur) =>
                        cur === size ? null : size,
                      )
                    }
                  >
                    {size === "ONE SIZE" ? "OS" : size}
                  </button>
                ))}
              </div>

              <strong>{t("color")}</strong>
              <div className="filter-colors">
                {COLOR_OPTIONS.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    className={`color-swatch-btn ${
                      selectedFilterColor === c.key ? "active" : ""
                    }`}
                    style={{ background: c.hex }}
                    title={locale === "en" ? c.en : c.vi}
                    onClick={() =>
                      setSelectedFilterColor((cur) =>
                        cur === c.key ? null : c.key,
                      )
                    }
                  />
                ))}
              </div>

              <strong>{t("type")}</strong>
              {categoryKeys.slice(1).map((value) => (
                <label key={value}>
                  <input
                    type="checkbox"
                    checked={selectedCategories.includes(
                      value as ProductCategory,
                    )}
                    onChange={() =>
                      toggleCategoryFilter(value as ProductCategory)
                    }
                  />{" "}
                  {categoryLabel(value)}
                </label>
              ))}

              {(query ||
                selectedCategories.length > 0 ||
                priceFilter !== "ALL" ||
                selectedFilterSize ||
                selectedFilterColor) && (
                <button
                  type="button"
                  className="clear-filter-btn"
                  onClick={clearAllFilters}
                >
                  {t("clearFilters")}
                </button>
              )}
            </aside>

            <div className="reference-grid">
              {filteredProducts.length === 0 ? (
                <div className="empty-catalog-message">
                  <p>{t("noProductsMatch")}</p>
                  <button type="button" onClick={clearAllFilters}>
                    {t("clearFilters")}
                  </button>
                </div>
              ) : (
                filteredProducts.map((product) => (
                  <article className="reference-card" key={product.id}>
                    <button
                      className="reference-card-image"
                      type="button"
                      onClick={() => openProduct(product)}
                    >
                      <ProductVisual product={product} locale={locale} />
                    </button>
                    <div className="reference-card-body">
                      <h2>{product.name[locale]}</h2>
                      <div className="card-price-rating">
                        <strong>{formatPrice(product.price, locale)}</strong>
                        {typeof product.averageRating === "number" &&
                          product.averageRating > 0 && (
                            <span className="card-rating-badge">
                              ★ {product.averageRating.toFixed(1)} (
                              {product.reviewCount ?? 0})
                            </span>
                          )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openProduct(product)}
                      >
                        {t("viewDetails")} →
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        </section>
      )}

      {screen === "detail" && selectedProduct && (
        <section className="reference-content detail-page">
          <div className="reference-breadcrumb">
            <button
              type="button"
              className="breadcrumb-link"
              onClick={() => setScreen("products")}
            >
              {t("clothingAccessories")}
            </button>{" "}
            / {categoryLabel(selectedProduct.category)} /{" "}
            {selectedProduct.name[locale]}
          </div>
          <div className="detail-layout">
            <div className="detail-card">
              <ProductVisual product={selectedProduct} locale={locale} />
              <div className="detail-thumbs">
                <span />
                <span />
                <span />
              </div>
            </div>
            <div className="detail-info">
              <span className="category-chip">
                {categoryLabel(selectedProduct.category)}
              </span>
              <h1>{selectedProduct.name[locale]}</h1>
              <div className="detail-price-row">
                <strong className="detail-price">
                  {formatPrice(selectedProduct.price, locale)}
                </strong>
                {typeof selectedProduct.totalStock === "number" && (
                  <span className="stock-badge">
                    {selectedProduct.totalStock > 0
                      ? t("stockRemaining", {
                          count: selectedProduct.totalStock,
                        })
                      : t("outOfStock")}
                  </span>
                )}
              </div>
              <p>{selectedProduct.description[locale]}</p>

              <label>
                {t("size")}
                <div className="filter-sizes">
                  {selectedProduct.sizes.map((size) => (
                    <button
                      key={size}
                      type="button"
                      className={selectedSize === size ? "active" : ""}
                      onClick={() => setSelectedSize(size)}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </label>

              <label>
                {t("color")}: <b>{colorDisplayLabel(selectedColor)}</b>
                <div className="detail-colors">
                  {selectedProduct.colors.map((colorName) => {
                    const swatch = COLOR_OPTIONS.find(
                      (c) => c.key.toLowerCase() === colorName.toLowerCase(),
                    );
                    return (
                      <button
                        key={colorName}
                        type="button"
                        className={`color-swatch-btn ${
                          selectedColor === colorName ? "active" : ""
                        }`}
                        style={{ background: swatch?.hex ?? "#172033" }}
                        title={colorDisplayLabel(colorName)}
                        onClick={() => setSelectedColor(colorName)}
                      />
                    );
                  })}
                </div>
              </label>

              <label>
                {t("quantity")}
                <div className="stepper">
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  >
                    −
                  </button>
                  <span>{quantity}</span>
                  <button
                    type="button"
                    onClick={() => setQuantity(quantity + 1)}
                  >
                    +
                  </button>
                </div>
              </label>

              <button
                className="primary-reference-button"
                type="button"
                onClick={() => void addToCart(selectedProduct)}
              >
                {t("productAddedToCart")}
              </button>
            </div>
            <CartSummary
              cart={cart}
              subtotal={subtotal}
              updateQuantity={(idx, delta) => void updateQuantity(idx, delta)}
              onCheckout={openCheckoutModal}
            />
          </div>

          {/* PRODUCT REVIEWS SECTION (Catalog Service - catalog_service.reviews) */}
          <section className="reviews-section">
            <div className="reviews-header">
              <div>
                <h2>{t("reviewsTitle")}</h2>
                <p className="reviews-subtitle">
                  {t("reviewsCount", { count: reviews.length })}
                  {reviews.length > 0 && (
                    <>
                      {" · "}
                      <strong className="stars-gold">
                        {renderStars(
                          reviews.reduce((s, r) => s + r.rating, 0) /
                            reviews.length,
                        )}
                      </strong>{" "}
                      (
                      {(
                        reviews.reduce((s, r) => s + r.rating, 0) /
                        reviews.length
                      ).toFixed(1)}
                      /5)
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="reviews-grid">
              <div className="reviews-list">
                {reviews.length === 0 ? (
                  <p className="reviews-empty">{t("noReviewsYet")}</p>
                ) : (
                  reviews.map((rev) => (
                    <article key={rev.id} className="review-card">
                      <div className="review-card-top">
                        <strong>{rev.customerName}</strong>
                        <span className="stars-gold">
                          {renderStars(rev.rating)}
                        </span>
                      </div>
                      <p className="review-comment">{rev.comment}</p>
                      <small className="review-date">
                        {formatDate(rev.createdAt, locale)}
                      </small>
                    </article>
                  ))
                )}
              </div>

              <div className="review-form-box">
                <h3>{t("writeReview")}</h3>
                {eligibleOrders.length > 0 ? (
                  <form onSubmit={handleReviewSubmit} className="review-form">
                    <p className="review-eligible-badge">
                      ✓{" "}
                      {t("reviewEligibleNote", {
                        code:
                          eligibleOrders.find(
                            (o) => o.orderId === selectedReviewOrderId,
                          )?.orderCode ?? eligibleOrders[0].orderCode,
                      })}
                    </p>

                    {eligibleOrders.length > 1 && (
                      <label>
                        {t("myOrders")}
                        <select
                          value={selectedReviewOrderId}
                          onChange={(e) =>
                            setSelectedReviewOrderId(e.target.value)
                          }
                        >
                          {eligibleOrders.map((ord) => (
                            <option key={ord.orderId} value={ord.orderId}>
                              {ord.orderCode} ({formatDate(ord.createdAt, locale)})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <label>
                      {t("ratingLabel")}
                      <div className="star-picker">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            className={
                              star <= reviewRating ? "star-btn active" : "star-btn"
                            }
                            onClick={() => setReviewRating(star)}
                          >
                            ★
                          </button>
                        ))}
                        <span>{reviewRating}/5</span>
                      </div>
                    </label>

                    <label>
                      {t("commentLabel")}
                      <textarea
                        rows={3}
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder={t("commentPlaceholder")}
                      />
                    </label>

                    {reviewFeedback && (
                      <p className={`feedback ${reviewFeedback.type}`}>
                        {reviewFeedback.text}
                      </p>
                    )}

                    <button
                      type="submit"
                      className="primary-reference-button"
                      disabled={isSubmittingReview}
                    >
                      {isSubmittingReview
                        ? t("submittingReview")
                        : t("submitReview")}
                    </button>
                  </form>
                ) : (
                  <div className="review-ineligible-box">
                    <p>{t("reviewIneligibleNote")}</p>
                    {reviewFeedback && (
                      <p className={`feedback ${reviewFeedback.type}`}>
                        {reviewFeedback.text}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>
        </section>
      )}

      {screen === "orders" && (
        <CustomerOrdersView
          orders={orders}
          locale={locale}
          onCancelOrder={(id) => void handleCancelOrder(id)}
          onViewDetail={(ord) => setSelectedOrderDetail(ord)}
          onOpenProductForReview={(productId) => {
            const found = catalogProducts.find((p) => p.id === productId);
            if (found) openProduct(found);
          }}
        />
      )}

      {screen === "profile" && (
        <section className="reference-content profile-page">
          <div className="reference-title-row">
            <div>
              <h1>
                {t("profileTitle")}{" "}
                <span className="customer-chip">{t("customer")}</span>
              </h1>
              <p>{t("profileSubtitle")}</p>
            </div>
          </div>

          <div className="profile-grid">
            <div className="profile-card">
              <h2>{t("myProfile")}</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setProfileFeedback(undefined);
                  if (
                    profileName.trim().length < 2 ||
                    !isValidPhone(profilePhone)
                  ) {
                    setProfileFeedback({
                      type: "error",
                      text: t("invalidPhone"),
                    });
                    return;
                  }
                  try {
                    const updated = await updateMyProfileApi({
                      fullName: profileName.trim(),
                      phone: profilePhone.trim(),
                    });
                    onUserUpdated?.(updated);
                    setReceiverName(updated.fullName);
                    setReceiverPhone(updated.phone);
                    setProfileFeedback({
                      type: "success",
                      text: t("profileUpdatedSuccess"),
                    });
                  } catch {
                    setProfileFeedback({
                      type: "error",
                      text: t("phoneAlreadyExists"),
                    });
                  }
                }}
                className="checkout-form"
              >
                <label>
                  {t("email")}
                  <input
                    type="email"
                    value={user?.email ?? ""}
                    disabled
                    className="readonly-input"
                  />
                  <small className="input-hint">{t("emailReadonlyNote")}</small>
                </label>
                <label>
                  {t("name")}
                  <input
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    required
                  />
                </label>
                <label>
                  {t("phone")}
                  <input
                    type="tel"
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    required
                  />
                </label>
                {profileFeedback && (
                  <p className={`feedback ${profileFeedback.type}`}>
                    {profileFeedback.text}
                  </p>
                )}
                <button type="submit" className="primary-reference-button">
                  {t("updateProfileBtn")}
                </button>
              </form>
            </div>

            <div className="profile-card">
              <h2>{t("changePasswordTitle")}</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPasswordFeedback(undefined);
                  if (newPassword.length < 6) {
                    setPasswordFeedback({
                      type: "error",
                      text: t("passwordMinLength"),
                    });
                    return;
                  }
                  if (newPassword !== confirmNewPassword) {
                    setPasswordFeedback({
                      type: "error",
                      text: t("passwordMismatch"),
                    });
                    return;
                  }
                  try {
                    await changeMyPasswordApi({
                      currentPassword,
                      newPassword,
                    });
                    setCurrentPassword("");
                    setNewPassword("");
                    setConfirmNewPassword("");
                    setPasswordFeedback({
                      type: "success",
                      text: t("passwordChangedSuccess"),
                    });
                  } catch {
                    setPasswordFeedback({
                      type: "error",
                      text: t("invalidCurrentPassword"),
                    });
                  }
                }}
                className="checkout-form"
              >
                <label>
                  {t("currentPasswordLabel")}
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                </label>
                <label>
                  {t("newPasswordLabel")}
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </label>
                <label>
                  {t("confirmNewPasswordLabel")}
                  <input
                    type="password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    required
                  />
                </label>
                {passwordFeedback && (
                  <p className={`feedback ${passwordFeedback.type}`}>
                    {passwordFeedback.text}
                  </p>
                )}
                <button type="submit" className="primary-reference-button">
                  {t("changePasswordBtn")}
                </button>
              </form>
            </div>
          </div>
        </section>
      )}

      {showCart && (
        <div
          className="reference-drawer-backdrop"
          onClick={() => setShowCart(false)}
        >
          <aside
            className="reference-cart-drawer"
            onClick={(event) => event.stopPropagation()}
          >
            <CartSummary
              cart={cart}
              subtotal={subtotal}
              updateQuantity={(idx, delta) => void updateQuantity(idx, delta)}
              onCheckout={openCheckoutModal}
            />
          </aside>
        </div>
      )}

      {showCheckoutModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowCheckoutModal(false)}
        >
          <div
            className="checkout-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="checkout-modal-header">
              <h2>{t("checkoutTitle")}</h2>
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
              >
                ✕
              </button>
            </div>
            <form onSubmit={handlePlaceOrder} className="checkout-form">
              <label>
                {t("receiverName")}
                <input
                  type="text"
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                  required
                />
              </label>
              <label>
                {t("receiverPhone")}
                <input
                  type="tel"
                  value={receiverPhone}
                  onChange={(e) => setReceiverPhone(e.target.value)}
                  placeholder="0901234567"
                  required
                />
              </label>
              <label>
                {t("shippingAddress")}
                <textarea
                  rows={3}
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder={t("shippingAddressPlaceholder")}
                  required
                />
              </label>
              <div className="checkout-summary-row">
                <span>
                  {t("cartSubtotal")} ({cartCount} {t("items")})
                </span>
                <strong>{formatPrice(subtotal, locale)}</strong>
              </div>
              {checkoutError && (
                <p className="feedback error">{checkoutError}</p>
              )}
              <button
                type="submit"
                className="primary-reference-button"
                disabled={isPlacingOrder}
              >
                {isPlacingOrder ? t("placingOrder") : t("placeOrderButton")}
              </button>
            </form>
          </div>
        </div>
      )}

      {selectedOrderDetail && (
        <div
          className="modal-backdrop"
          onClick={() => setSelectedOrderDetail(null)}
        >
          <div
            className="checkout-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="checkout-modal-header">
              <h2>
                {t("orderDetailTitle", {
                  code: selectedOrderDetail.orderCode,
                })}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedOrderDetail(null)}
              >
                ✕
              </button>
            </div>
            <div className="order-detail-body">
              <p>
                <strong>{t("orderReceiver")}:</strong>{" "}
                {selectedOrderDetail.receiverName} ·{" "}
                {selectedOrderDetail.receiverPhone}
              </p>
              <p>
                <strong>{t("orderAddress")}:</strong>{" "}
                {selectedOrderDetail.shippingAddress}
              </p>
              <p>
                <strong>{t("orderDate")}:</strong>{" "}
                {formatDate(selectedOrderDetail.createdAt, locale)}
              </p>
              <div className="order-detail-items">
                {selectedOrderDetail.items.map((item) => (
                  <div key={item.id} className="order-detail-item-row">
                    <div>
                      <b>{item.productNameSnapshot}</b>
                      <small>
                        {t("size")} {item.size} · {item.color} × {item.quantity}
                      </small>
                    </div>
                    <div className="order-detail-item-actions">
                      <strong>
                        {formatPrice(item.unitPrice * item.quantity, locale)}
                      </strong>
                      {selectedOrderDetail.status === "COMPLETED" && (
                        <button
                          type="button"
                          className="mini-review-btn"
                          onClick={() => {
                            const targetId = item.productId;
                            setSelectedOrderDetail(null);
                            const found = catalogProducts.find(
                              (p) => p.id === targetId,
                            );
                            if (found) openProduct(found);
                          }}
                        >
                          ★ {t("reviewThisProduct")}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="checkout-summary-row">
                <span>{t("totalCol")}</span>
                <strong>
                  {formatPrice(selectedOrderDetail.subtotal, locale)}
                </strong>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function CartSummary({
  cart,
  subtotal,
  updateQuantity,
  onCheckout,
}: {
  cart: CartItem[];
  subtotal: number;
  updateQuantity: (index: number, delta: number) => void;
  onCheckout: () => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === "en" ? "en" : "vi";

  return (
    <aside className="reference-cart">
      <div className="cart-heading">
        <h2>{t("cart")}</h2>
        <b>
          {t("orderItems", {
            count: cart.reduce((sum, item) => sum + item.quantity, 0),
          })}
        </b>
      </div>
      {cart.length === 0 ? (
        <p className="cart-empty">{t("emptyCart")}</p>
      ) : (
        cart.map((item, index) => (
          <div
            className="reference-cart-item"
            key={`${item.product.id}-${item.size}-${item.color}`}
          >
            <ProductVisual product={item.product} locale={locale} />
            <div>
              <h3>{item.product.name[locale]}</h3>
              <p>
                {t("size")} {item.size} · {item.color}
              </p>
              <strong>
                {formatPrice(item.product.price * item.quantity, locale)}
              </strong>
              <div className="mini-stepper">
                <button type="button" onClick={() => updateQuantity(index, -1)}>
                  −
                </button>
                {item.quantity}
                <button type="button" onClick={() => updateQuantity(index, 1)}>
                  +
                </button>
              </div>
            </div>
          </div>
        ))
      )}
      <div className="cart-total">
        <span>{t("cartSubtotal")}</span>
        <strong>{formatPrice(subtotal, locale)}</strong>
      </div>
      <small>{t("shippingNote")}</small>
      <button
        className="primary-reference-button"
        type="button"
        disabled={cart.length === 0}
        onClick={onCheckout}
      >
        {t("checkoutPayment")}
      </button>
    </aside>
  );
}

function CustomerOrdersView({
  orders,
  locale,
  onCancelOrder,
  onViewDetail,
  onOpenProductForReview,
}: {
  orders: OrderRecord[];
  locale: "vi" | "en";
  onCancelOrder: (orderId: string) => void;
  onViewDetail: (order: OrderRecord) => void;
  onOpenProductForReview: (productId: string) => void;
}) {
  const { t } = useTranslation();

  function statusTranslationKey(status: OrderRecord["status"]) {
    return {
      PENDING: "orderPending",
      SHIPPING: "orderShipping",
      COMPLETED: "orderCompleted",
      CANCELLED: "orderCancelled",
    }[status];
  }

  return (
    <section className="reference-content orders-page">
      <div className="reference-title-row">
        <div>
          <h1>
            {t("myOrders")}{" "}
            <span className="customer-chip">{t("customer")}</span>
          </h1>
          <p>{t("orderHistory")}</p>
        </div>
      </div>
      <div className="order-cards">
        {orders.map((order) => {
          const itemCount = order.items.reduce((s, i) => s + i.quantity, 0);
          return (
            <article key={order.id}>
              <div>
                <b>{order.orderCode}</b>
                <span className={`status-pill status-${order.status.toLowerCase()}`}>
                  {t(statusTranslationKey(order.status))}
                </span>
              </div>
              <p>
                {formatDate(order.createdAt, locale)} ·{" "}
                {t("orderItems", { count: itemCount })}
              </p>
              <strong>{formatPrice(order.subtotal, locale)}</strong>
              <div className="order-card-actions">
                <button type="button" onClick={() => onViewDetail(order)}>
                  {t("orderDetails")}
                </button>
                {order.status === "PENDING" && (
                  <button
                    type="button"
                    className="cancel-order-btn"
                    onClick={() => onCancelOrder(order.id)}
                  >
                    {t("cancelOrder")}
                  </button>
                )}
                {order.status === "COMPLETED" && order.items[0] && (
                  <button
                    type="button"
                    className="review-order-btn"
                    onClick={() =>
                      onOpenProductForReview(order.items[0].productId)
                    }
                  >
                    ★ {t("reviewThisProduct")}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <p className="cancel-policy-note">{t("onlyPendingCanCancel")}</p>
    </section>
  );
}

export default CatalogPage;
