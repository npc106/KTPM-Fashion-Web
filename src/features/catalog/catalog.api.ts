import { getAccessToken } from "../auth/auth.api";
import { mockProducts, type ProductCategory } from "./catalog.mock";

export type { ProductCategory };
export type ProductStatus = "ACTIVE" | "INACTIVE";
export type ReviewStatus = "VISIBLE" | "HIDDEN" | "PENDING";
export type OrderStatus = "PENDING" | "SHIPPING" | "COMPLETED" | "CANCELLED";

export interface ProductVariant {
  id: string;
  productId: string;
  size: string;
  color: string;
  stockQuantity: number;
}

export interface ProductItem {
  id: string;
  category: ProductCategory;
  name: { vi: string; en: string };
  description: { vi: string; en: string };
  price: number;
  image: string;
  images?: string[];
  colors: string[];
  sizes: string[];
  variants?: ProductVariant[];
  status?: ProductStatus;
  totalStock?: number;
  averageRating?: number;
  reviewCount?: number;
  createdAt?: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  productName?: { vi: string; en: string };
  customerId: string;
  customerName: string;
  orderId: string;
  rating: number;
  comment: string;
  status: ReviewStatus;
  createdAt: string;
}

export interface EligibleOrderForReview {
  orderId: string;
  orderCode: string;
  createdAt: string;
}

export interface ServerCartItem {
  id: string;
  cartId: string;
  productId: string;
  variantId: string;
  productNameSnapshot: string;
  size: string;
  color: string;
  unitPrice: number;
  quantity: number;
}

export interface ServerCart {
  id: string;
  customerId: string;
  items: ServerCartItem[];
  totalQuantity: number;
  subtotal: number;
  updatedAt: string;
}

export interface OrderItemSnapshot {
  id: string;
  orderId: string;
  productId: string;
  variantId: string;
  productNameSnapshot: string;
  size: string;
  color: string;
  unitPrice: number;
  quantity: number;
}

export interface OrderRecord {
  id: string;
  orderCode: string;
  customerId: string;
  receiverName: string;
  receiverPhone: string;
  shippingAddress: string;
  subtotal: number;
  status: OrderStatus;
  items: OrderItemSnapshot[];
  createdAt: string;
  updatedAt: string;
  cancelledAt?: string;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  eventType: string;
  title: { vi: string; en: string };
  message: { vi: string; en: string };
  readAt?: string;
  deliveryStatus: "PENDING" | "SENT" | "FAILED";
  createdAt: string;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getAccessToken();
  const lang = localStorage.getItem("language") ?? "vi";
  return {
    "Content-Type": "application/json",
    "Accept-Language": lang,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra ?? {}),
  };
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...authHeaders(),
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  const body = (await response.json().catch(() => ({}))) as T & {
    code?: string;
    message?: string;
  };
  if (!response.ok) {
    throw {
      code: body.code ?? "API_ERROR",
      message: body.message ?? "Request failed",
    };
  }
  return body;
}

// ==========================================
// CATALOG & REVIEWS API
// ==========================================

export async function fetchProducts(): Promise<ProductItem[]> {
  try {
    const res = await apiFetch<{ products: ProductItem[] }>("/api/products");
    return res.products;
  } catch {
    return mockProducts.map((p) => ({
      ...p,
      status: "ACTIVE",
      totalStock: 50,
      averageRating: 4.8,
      reviewCount: 2,
    }));
  }
}

export async function fetchProductReviews(productId: string): Promise<{
  reviews: ProductReview[];
  eligibleOrders: EligibleOrderForReview[];
}> {
  return apiFetch<{
    reviews: ProductReview[];
    eligibleOrders: EligibleOrderForReview[];
  }>(`/api/products/${encodeURIComponent(productId)}/reviews`);
}

export async function submitProductReview(
  productId: string,
  payload: { rating: number; comment: string; orderId?: string },
): Promise<ProductReview> {
  const res = await apiFetch<{ review: ProductReview }>(
    `/api/products/${encodeURIComponent(productId)}/reviews`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
  return res.review;
}

// ==========================================
// CART API
// ==========================================

export async function fetchCart(): Promise<ServerCart> {
  const res = await apiFetch<{ cart: ServerCart }>("/api/cart");
  return res.cart;
}

export async function addCartItemApi(payload: {
  productId: string;
  size: string;
  color: string;
  quantity: number;
}): Promise<ServerCart> {
  const res = await apiFetch<{ cart: ServerCart }>("/api/cart/items", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res.cart;
}

export async function updateCartItemApi(
  itemId: string,
  quantity: number,
): Promise<ServerCart> {
  const res = await apiFetch<{ cart: ServerCart }>(
    `/api/cart/items/${encodeURIComponent(itemId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    },
  );
  return res.cart;
}

export async function clearCartApi(): Promise<ServerCart> {
  const res = await apiFetch<{ cart: ServerCart }>("/api/cart", {
    method: "DELETE",
  });
  return res.cart;
}

// ==========================================
// ORDER API
// ==========================================

export async function fetchCustomerOrders(): Promise<OrderRecord[]> {
  const res = await apiFetch<{ orders: OrderRecord[] }>("/api/orders");
  return res.orders;
}

export async function createOrderApi(payload: {
  receiverName: string;
  receiverPhone: string;
  shippingAddress: string;
  idempotencyKey: string;
  items: Array<{
    productId: string;
    size: string;
    color: string;
    quantity: number;
  }>;
}): Promise<OrderRecord> {
  const res = await apiFetch<{ order: OrderRecord }>("/api/orders", {
    method: "POST",
    headers: {
      "Idempotency-Key": payload.idempotencyKey,
    },
    body: JSON.stringify(payload),
  });
  return res.order;
}

export async function cancelCustomerOrderApi(
  orderId: string,
): Promise<OrderRecord> {
  const res = await apiFetch<{ order: OrderRecord }>(
    `/api/orders/${encodeURIComponent(orderId)}/cancel`,
    { method: "POST" },
  );
  return res.order;
}

// ==========================================
// NOTIFICATIONS API
// ==========================================

export async function fetchNotifications(): Promise<AppNotification[]> {
  const res = await apiFetch<{ notifications: AppNotification[] }>(
    "/api/notifications",
  );
  return res.notifications;
}

export async function markAllNotificationsReadApi(): Promise<void> {
  await apiFetch("/api/notifications/read-all", { method: "POST" });
}

// ==========================================
// ADMIN API (Catalog, Orders, Reviews)
// ==========================================

export async function fetchAdminProducts(): Promise<ProductItem[]> {
  const res = await apiFetch<{ products: ProductItem[] }>("/api/admin/products");
  return res.products;
}

/** Uploads a product photo (admin only) and returns its URL for `image`. */
export async function uploadProductImageApi(file: File): Promise<string> {
  const response = await fetch("/api/uploads/product-image", {
    method: "POST",
    headers: {
      "Content-Type": file.type,
      Authorization: `Bearer ${getAccessToken() ?? ""}`,
    },
    body: file,
  });
  const body = (await response.json().catch(() => ({}))) as {
    url?: string;
    code?: string;
    message?: string;
  };
  if (!response.ok || !body.url) {
    throw Object.assign(new Error(body.message ?? "Upload failed"), {
      code: body.code,
    });
  }
  return body.url;
}

/** One size + colour line with its own stock, as entered by the admin. */
export interface AdminVariantInput {
  size: string;
  color: string;
  stockQuantity: number;
}

export async function createAdminProductApi(payload: {
  nameVi: string;
  nameEn: string;
  descriptionVi: string;
  descriptionEn: string;
  category: ProductCategory;
  price: number;
  image?: string;
  variants: AdminVariantInput[];
}): Promise<ProductItem> {
  const res = await apiFetch<{ product: ProductItem }>("/api/products", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res.product;
}

export async function updateAdminProductApi(
  productId: string,
  payload: {
    nameVi: string;
    nameEn: string;
    descriptionVi: string;
    descriptionEn: string;
    category: ProductCategory;
    price: number;
    image?: string;
    variants?: AdminVariantInput[];
  },
): Promise<ProductItem> {
  const res = await apiFetch<{ product: ProductItem }>(
    `/api/products/${encodeURIComponent(productId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
  return res.product;
}

export async function updateAdminProductStatusApi(
  productId: string,
  status: ProductStatus,
): Promise<ProductItem> {
  const res = await apiFetch<{ product: ProductItem }>(
    `/api/products/${encodeURIComponent(productId)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    },
  );
  return res.product;
}

export async function fetchAdminOrders(): Promise<OrderRecord[]> {
  const res = await apiFetch<{ orders: OrderRecord[] }>("/api/admin/orders");
  return res.orders;
}

export async function updateAdminOrderStatusApi(
  orderId: string,
  status: OrderStatus,
): Promise<OrderRecord> {
  const res = await apiFetch<{ order: OrderRecord }>(
    `/api/admin/orders/${encodeURIComponent(orderId)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    },
  );
  return res.order;
}

export async function fetchAdminReviews(): Promise<ProductReview[]> {
  const res = await apiFetch<{ reviews: ProductReview[] }>("/api/admin/reviews");
  return res.reviews;
}

export async function moderateAdminReviewApi(
  reviewId: string,
  status: ReviewStatus,
): Promise<ProductReview> {
  const res = await apiFetch<{ review: ProductReview }>(
    `/api/reviews/${encodeURIComponent(reviewId)}/moderation`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    },
  );
  return res.review;
}

