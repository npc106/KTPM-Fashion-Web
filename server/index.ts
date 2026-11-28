import "dotenv/config";
import { randomUUID } from "node:crypto";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import {
  createToken,
  readToken,
  toPublicUser,
  verifyPassword,
  type PublicUser,
  type UserStatus,
} from "./auth.js";
import {
  createUser,
  checkDatabaseConnection,
  closeDatabase,
  findUserByEmail,
  findUserById,
  listUsers,
  seedAdmin,
  seedDefaultCustomer,
  updateUserPassword,
  updateUserProfile,
  updateUserRole,
  updateUserStatus,
} from "./store.js";
import { isValidEmail, isValidPhone, normalizePhone } from "./validation.js";
import {
  ACCEPTED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  UPLOAD_DIR,
  UPLOAD_URL_PREFIX,
  detectImageExtension,
  saveProductImage,
} from "./uploads.js";
import {
  createCatalogProduct,
  normalizeVariantInputs,
  type VariantInput,
  createProductReview,
  ensureCatalogSchemaAndSeed,
  getCatalogProductById,
  hasCustomerReviewedOrderProduct,
  listAllReviewsForAdmin,
  listCatalogProducts,
  listProductReviews,
  updateCatalogProduct,
  updateCatalogProductStatus,
  updateReviewModerationStatus,
  verifyAndDeductStock,
  type ProductCategory,
  type ProductStatus,
  type ReviewStatus,
} from "./catalog.service.js";
import {
  clearCustomerCart,
  ensureCartSchema,
  getCustomerCart,
  removeCartItem,
  updateCartItemQuantity,
  upsertCartItem,
} from "./cart.service.js";
import {
  createOrderRecord,
  ensureDemoOrdersForCustomer,
  ensureOrderSchema,
  findCompletedOrdersForCustomerProduct,
  getOrderById,
  isValidOrderTransition,
  listAllOrdersForAdmin,
  listOrdersByCustomer,
  transitionOrderStatus,
  type OrderStatus,
} from "./order.service.js";
import {
  ensureNotificationSchema,
  listNotificationsByRecipient,
  markAllNotificationsRead,
  markNotificationRead,
  publishNotificationEvent,
} from "./notification.service.js";

const app = express();
const port = Number(process.env.PORT ?? 3001);

app.use(express.json({ limit: "64kb" }));

// API Gateway Layer: CORS, correlationId, requestId, Accept-Language
app.use((request, response, next) => {
  const requestId = request.header("x-request-id") ?? randomUUID();
  const correlationId = request.header("x-correlation-id") ?? requestId;
  response.header("X-Request-Id", requestId);
  response.header("X-Correlation-Id", correlationId);
  response.header(
    "Access-Control-Allow-Origin",
    process.env.CLIENT_ORIGIN ?? "http://localhost:5173",
  );
  response.header(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, Accept-Language, Idempotency-Key, X-Request-Id, X-Correlation-Id",
  );
  response.header(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  );
  if (request.method === "OPTIONS") {
    response.sendStatus(204);
    return;
  }
  next();
});

interface AuthenticatedRequest extends Request {
  currentUser?: PublicUser;
}

function bearerToken(request: Request): string | undefined {
  const header = request.header("authorization");
  return header?.startsWith("Bearer ") ? header.slice(7) : undefined;
}

async function requireAuth(
  request: AuthenticatedRequest,
  response: Response,
  next: NextFunction,
): Promise<void> {
  const token = bearerToken(request);
  const claims = token ? readToken(token) : undefined;
  const user = claims ? await findUserById(claims.sub) : undefined;
  if (!user || user.status !== "ACTIVE") {
    response
      .status(401)
      .json({ code: "UNAUTHORIZED", message: "Authentication required" });
    return;
  }
  request.currentUser = toPublicUser(user);
  next();
}

function requireAdmin(
  request: AuthenticatedRequest,
  response: Response,
  next: NextFunction,
): void {
  if (request.currentUser?.role !== "ADMIN") {
    response
      .status(403)
      .json({ code: "FORBIDDEN", message: "Admin role required" });
    return;
  }
  next();
}

app.get("/api/health", (_request, response) =>
  response.json({
    status: "ok",
    services: {
      identity: "up",
      catalog: "up",
      cart: "up",
      order: "up",
      notification: "up",
    },
  }),
);

// ==========================================
// 1. IDENTITY SERVICE (/api/auth/* & /api/admin/users/*)
// ==========================================

app.post("/api/auth/register", async (request, response, next) => {
  try {
    const { fullName, email, phone, password } = request.body as Record<
      string,
      unknown
    >;
    const normalizedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : "";
    const normalizedPhone = typeof phone === "string" ? normalizePhone(phone) : "";
    if (
      typeof fullName !== "string" ||
      fullName.trim().length < 2 ||
      fullName.trim().length > 50 ||
      !isValidEmail(normalizedEmail) ||
      !isValidPhone(normalizedPhone) ||
      typeof password !== "string" ||
      password.length < 6
    ) {
      response.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Invalid registration data",
      });
      return;
    }
    if (await findUserByEmail(normalizedEmail)) {
      response.status(409).json({
        code: "EMAIL_ALREADY_EXISTS",
        message: "Email already registered",
      });
      return;
    }
    try {
      const user = await createUser(
        fullName.trim(),
        normalizedEmail,
        normalizedPhone,
        password,
      );
      await ensureDemoOrdersForCustomer(user.id, user.fullName, user.phone);
      void publishNotificationEvent({
        recipientId: user.id,
        eventType: "USER_REGISTERED",
        titleVi: "Chào mừng đến với Fashion House",
        titleEn: "Welcome to Fashion House",
        messageVi: `Tài khoản ${user.email} đã được tạo thành công.`,
        messageEn: `Your account ${user.email} has been created successfully.`,
      });
      response.status(201).json({ email: user.email });
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        response.status(409).json({
          code: "ACCOUNT_ALREADY_EXISTS",
          message: "Email or phone already registered",
        });
        return;
      }
      throw error;
    }
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/login", async (request, response, next) => {
  try {
    const { email, password } = request.body as Record<string, unknown>;
    const user =
      typeof email === "string"
        ? await findUserByEmail(email.trim().toLowerCase())
        : undefined;
    if (
      !user ||
      user.status !== "ACTIVE" ||
      typeof password !== "string" ||
      !verifyPassword(password, user.passwordHash)
    ) {
      response.status(401).json({
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password",
      });
      return;
    }
    if (user.role === "CUSTOMER") {
      await ensureDemoOrdersForCustomer(user.id, user.fullName, user.phone);
    }
    const publicUser = toPublicUser(user);
    response.json({ accessToken: createToken(publicUser), user: publicUser });
  } catch (error) {
    next(error);
  }
});

app.get(
  "/api/auth/me",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const currentUser = request.currentUser!;
      if (currentUser.role === "CUSTOMER") {
        await ensureDemoOrdersForCustomer(
          currentUser.id,
          currentUser.fullName,
          currentUser.phone,
        );
      }
      response.json({ user: currentUser });
    } catch (error) {
      next(error);
    }
  },
);

// FR-12: Update Customer/User Profile (fullName & phone; email is immutable)
app.patch(
  "/api/users/me",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const currentUser = request.currentUser!;
      const { fullName, phone } = request.body as {
        fullName?: string;
        phone?: string;
      };
      if (
        typeof fullName !== "string" ||
        fullName.trim().length < 2 ||
        fullName.trim().length > 50 ||
        typeof phone !== "string" ||
        !isValidPhone(phone)
      ) {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Full name (2-50 chars) and a valid phone number (8-15 digits) are required",
        });
        return;
      }
      try {
        const updated = await updateUserProfile(
          currentUser.id,
          fullName,
          normalizePhone(phone),
        );
        if (!updated) {
          response
            .status(404)
            .json({ code: "USER_NOT_FOUND", message: "User not found" });
          return;
        }
        response.json({ user: toPublicUser(updated) });
      } catch (err) {
        if ((err as { code?: string }).code === "23505") {
          response.status(409).json({
            code: "PHONE_ALREADY_EXISTS",
            message: "Phone number already in use by another account",
          });
          return;
        }
        throw err;
      }
    } catch (error) {
      next(error);
    }
  },
);

// FR-13: Change Password (verify current password; new password >= 6 chars)
app.post(
  "/api/users/me/change-password",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const currentUser = request.currentUser!;
      const { currentPassword, newPassword } = request.body as {
        currentPassword?: string;
        newPassword?: string;
      };
      if (
        typeof currentPassword !== "string" ||
        typeof newPassword !== "string" ||
        newPassword.length < 6
      ) {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Current password and new password (min 6 chars) required",
        });
        return;
      }
      const stored = await findUserById(currentUser.id);
      if (!stored || !verifyPassword(currentPassword, stored.passwordHash)) {
        response.status(401).json({
          code: "INVALID_CURRENT_PASSWORD",
          message: "Current password is incorrect",
        });
        return;
      }
      await updateUserPassword(currentUser.id, newPassword);
      response.json({ ok: true });
    } catch (error) {
      next(error);
    }
  },
);

app.patch(
  "/api/admin/users/:id/role",
  requireAuth,
  requireAdmin,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const userId = String(request.params.id);
      const role = (request.body as { role?: "CUSTOMER" | "ADMIN" }).role;
      if (role !== "CUSTOMER" && role !== "ADMIN") {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Role must be CUSTOMER or ADMIN",
        });
        return;
      }
      if (userId === request.currentUser?.id && role !== "ADMIN") {
        response.status(400).json({
          code: "SELF_DEMOTION_NOT_ALLOWED",
          message: "You cannot remove your own ADMIN role",
        });
        return;
      }
      const updated = await updateUserRole(userId, role);
      if (!updated) {
        response
          .status(404)
          .json({ code: "USER_NOT_FOUND", message: "User not found" });
        return;
      }
      response.json({ user: toPublicUser(updated) });
    } catch (error) {
      next(error);
    }
  },
);

app.get(
  "/api/admin/stats",
  requireAuth,
  requireAdmin,
  async (_request, response, next) => {
    try {
      const users = await listUsers();
      response.json({
        totalUsers: users.length,
        customers: users.filter((user) => user.role === "CUSTOMER").length,
        admins: users.filter((user) => user.role === "ADMIN").length,
        latestUsers: users
          .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
          .slice(0, 10)
          .map(toPublicUser),
      });
    } catch (error) {
      next(error);
    }
  },
);

app.get(
  "/api/admin/users",
  requireAuth,
  requireAdmin,
  async (_request, response, next) => {
    try {
      const users = await listUsers();
      response.json({ users: users.map(toPublicUser) });
    } catch (error) {
      next(error);
    }
  },
);

app.patch(
  "/api/admin/users/:id/status",
  requireAuth,
  requireAdmin,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const status = (request.body as { status?: UserStatus }).status;
      if (status !== "ACTIVE" && status !== "SUSPENDED") {
        response
          .status(400)
          .json({ code: "VALIDATION_ERROR", message: "Invalid user status" });
        return;
      }
      const userId =
        typeof request.params.id === "string" ? request.params.id : undefined;
      if (!userId) {
        response
          .status(400)
          .json({ code: "VALIDATION_ERROR", message: "User id is required" });
        return;
      }
      const target = await findUserById(userId);
      if (!target) {
        response
          .status(404)
          .json({ code: "USER_NOT_FOUND", message: "User not found" });
        return;
      }
      if (target.role === "ADMIN" && target.id === request.currentUser?.id) {
        response.status(400).json({
          code: "SELF_SUSPENSION_NOT_ALLOWED",
          message: "You cannot suspend your own account",
        });
        return;
      }
      const updatedUser = await updateUserStatus(target.id, status);
      response.json({
        user: updatedUser ? toPublicUser(updatedUser) : undefined,
      });
    } catch (error) {
      next(error);
    }
  },
);

// ==========================================
// 2. CATALOG SERVICE (/api/products & /api/reviews)
// ==========================================

app.get("/api/products", async (_request, response, next) => {
  try {
    const products = await listCatalogProducts({ includeInactive: false });
    response.json({ products });
  } catch (error) {
    next(error);
  }
});

app.get("/api/products/:id", async (request, response, next) => {
  try {
    const product = await getCatalogProductById(String(request.params.id));
    if (!product) {
      response
        .status(404)
        .json({ code: "PRODUCT_NOT_FOUND", message: "Product not found" });
      return;
    }
    response.json({ product });
  } catch (error) {
    next(error);
  }
});

app.get(
  "/api/admin/products",
  requireAuth,
  requireAdmin,
  async (_request, response, next) => {
    try {
      const products = await listCatalogProducts({ includeInactive: true });
      response.json({ products });
    } catch (error) {
      next(error);
    }
  },
);

// Product photo upload (admin only). Accepts the raw image bytes and checks the
// real file signature, not just the declared Content-Type.
app.use(UPLOAD_URL_PREFIX, express.static(UPLOAD_DIR));
app.post(
  "/api/uploads/product-image",
  requireAuth,
  requireAdmin,
  express.raw({
    type: [...ACCEPTED_IMAGE_TYPES],
    limit: MAX_IMAGE_BYTES,
  }),
  (request: AuthenticatedRequest, response, next) => {
    try {
      const body = request.body as unknown;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Send an image (JPEG, PNG or WebP) as the request body",
        });
        return;
      }
      const extension = detectImageExtension(body);
      if (!extension) {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message: "File is not a valid JPEG, PNG or WebP image",
        });
        return;
      }
      response.status(201).json({ url: saveProductImage(body, extension) });
    } catch (error) {
      next(error);
    }
  },
);

app.post(
  "/api/products",
  requireAuth,
  requireAdmin,
  async (request, response, next) => {
    try {
      const body = request.body as {
        nameVi?: string;
        nameEn?: string;
        descriptionVi?: string;
        descriptionEn?: string;
        category?: ProductCategory;
        price?: number;
        image?: string;
        variants?: VariantInput[];
      };
      if (
        !body.nameVi?.trim() ||
        !body.nameEn?.trim() ||
        typeof body.price !== "number" ||
        body.price < 0 ||
        !Array.isArray(body.variants) ||
        normalizeVariantInputs(body.variants).length === 0
      ) {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Invalid product data",
        });
        return;
      }
      const category: ProductCategory =
        body.category === "NEW" ||
        body.category === "CLOTHING" ||
        body.category === "ACCESSORIES"
          ? body.category
          : "CLOTHING";
      const created = await createCatalogProduct({
        nameVi: body.nameVi,
        nameEn: body.nameEn,
        descriptionVi: body.descriptionVi ?? "",
        descriptionEn: body.descriptionEn ?? "",
        category,
        price: body.price,
        image: body.image,
        variants: body.variants ?? [],
      });
      response.status(201).json({ product: created });
    } catch (error) {
      next(error);
    }
  },
);

app.put(
  "/api/products/:id",
  requireAuth,
  requireAdmin,
  async (request, response, next) => {
    try {
      const productId = String(request.params.id);
      const body = request.body as {
        nameVi?: string;
        nameEn?: string;
        descriptionVi?: string;
        descriptionEn?: string;
        category?: ProductCategory;
        price?: number;
        image?: string;
        variants?: VariantInput[];
      };
      if (
        !body.nameVi?.trim() ||
        !body.nameEn?.trim() ||
        typeof body.price !== "number" ||
        body.price < 0 ||
        (body.variants !== undefined &&
          (!Array.isArray(body.variants) ||
            normalizeVariantInputs(body.variants).length === 0))
      ) {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Invalid product data",
        });
        return;
      }
      const category: ProductCategory =
        body.category === "NEW" ||
        body.category === "CLOTHING" ||
        body.category === "ACCESSORIES"
          ? body.category
          : "CLOTHING";
      const updated = await updateCatalogProduct(productId, {
        nameVi: body.nameVi,
        nameEn: body.nameEn,
        descriptionVi: body.descriptionVi ?? "",
        descriptionEn: body.descriptionEn ?? "",
        category,
        price: body.price,
        image: body.image,
        variants: body.variants,
      });
      if (!updated) {
        response
          .status(404)
          .json({ code: "PRODUCT_NOT_FOUND", message: "Product not found" });
        return;
      }
      response.json({ product: updated });
    } catch (error) {
      next(error);
    }
  },
);

app.patch(
  "/api/products/:id/status",
  requireAuth,
  requireAdmin,
  async (request, response, next) => {
    try {
      const productId = String(request.params.id);
      const status = (request.body as { status?: ProductStatus }).status;
      if (status !== "ACTIVE" && status !== "INACTIVE") {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Invalid product status",
        });
        return;
      }
      const updated = await updateCatalogProductStatus(productId, status);
      if (!updated) {
        response
          .status(404)
          .json({ code: "PRODUCT_NOT_FOUND", message: "Product not found" });
        return;
      }
      response.json({ product: updated });
    } catch (error) {
      next(error);
    }
  },
);

// Product Reviews (FR-05 & ADM-09)
app.get("/api/products/:id/reviews", async (request, response, next) => {
  try {
    const productId = String(request.params.id);
    const reviews = await listProductReviews(productId, false);

    // Check if an authenticated customer is requesting, so we can also return their eligible completed orders
    const token = bearerToken(request);
    const claims = token ? readToken(token) : undefined;
    let eligibleOrders: Array<{
      orderId: string;
      orderCode: string;
      createdAt: string;
    }> = [];
    if (claims?.sub) {
      const completed = await findCompletedOrdersForCustomerProduct(
        claims.sub,
        productId,
      );
      for (const ord of completed) {
        const alreadyReviewed = await hasCustomerReviewedOrderProduct(
          claims.sub,
          ord.orderId,
          productId,
        );
        if (!alreadyReviewed) {
          eligibleOrders.push(ord);
        }
      }
    }

    response.json({ reviews, eligibleOrders });
  } catch (error) {
    next(error);
  }
});

app.post(
  "/api/products/:id/reviews",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const productId = String(request.params.id);
      const currentUser = request.currentUser!;
      const { rating, comment, orderId } = request.body as {
        rating?: number;
        comment?: string;
        orderId?: string;
      };

      const numericRating = Number(rating);
      if (
        !Number.isInteger(numericRating) ||
        numericRating < 1 ||
        numericRating > 5 ||
        typeof comment !== "string" ||
        comment.trim().length < 2
      ) {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Rating must be 1-5 and comment is required",
        });
        return;
      }

      const product = await getCatalogProductById(productId);
      if (!product) {
        response
          .status(404)
          .json({ code: "PRODUCT_NOT_FOUND", message: "Product not found" });
        return;
      }

      // Inter-service verification with Order Service:
      // FR-05: Only customers who purchased this product in a COMPLETED order can submit a review.
      const completedOrders = await findCompletedOrdersForCustomerProduct(
        currentUser.id,
        productId,
      );
      if (completedOrders.length === 0) {
        response.status(403).json({
          code: "REVIEW_NOT_ELIGIBLE",
          message:
            "Only customers with a completed order containing this product can submit a review.",
        });
        return;
      }

      const targetOrder = orderId
        ? completedOrders.find((o) => o.orderId === orderId)
        : completedOrders[0];

      if (!targetOrder) {
        response.status(403).json({
          code: "REVIEW_NOT_ELIGIBLE",
          message: "Order is not eligible for reviewing this product.",
        });
        return;
      }

      const alreadyReviewed = await hasCustomerReviewedOrderProduct(
        currentUser.id,
        targetOrder.orderId,
        productId,
      );
      if (alreadyReviewed) {
        response.status(409).json({
          code: "REVIEW_ALREADY_SUBMITTED",
          message: "You have already reviewed this product for this order.",
        });
        return;
      }

      const review = await createProductReview({
        productId,
        customerId: currentUser.id,
        customerName: currentUser.fullName,
        orderId: targetOrder.orderId,
        rating: numericRating,
        comment,
      });

      void publishNotificationEvent({
        recipientId: currentUser.id,
        eventType: "REVIEW_SUBMITTED",
        titleVi: "Đánh giá sản phẩm đã được ghi nhận",
        titleEn: "Product review submitted",
        messageVi: `Cảm ơn bạn đã đánh giá ${numericRating} sao cho "${product.name.vi}".`,
        messageEn: `Thank you for rating "${product.name.en}" ${numericRating} stars.`,
      });

      response.status(201).json({ review });
    } catch (error) {
      next(error);
    }
  },
);

app.get(
  "/api/admin/reviews",
  requireAuth,
  requireAdmin,
  async (_request, response, next) => {
    try {
      const reviews = await listAllReviewsForAdmin();
      response.json({ reviews });
    } catch (error) {
      next(error);
    }
  },
);

app.patch(
  "/api/reviews/:id/moderation",
  requireAuth,
  requireAdmin,
  async (request, response, next) => {
    try {
      const reviewId = String(request.params.id);
      const status = (request.body as { status?: ReviewStatus }).status;
      if (
        status !== "VISIBLE" &&
        status !== "HIDDEN" &&
        status !== "PENDING"
      ) {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Invalid review moderation status",
        });
        return;
      }
      const updated = await updateReviewModerationStatus(reviewId, status);
      if (!updated) {
        response
          .status(404)
          .json({ code: "REVIEW_NOT_FOUND", message: "Review not found" });
        return;
      }
      response.json({ review: updated });
    } catch (error) {
      next(error);
    }
  },
);

// ==========================================
// 3. CART SERVICE (/api/cart/*)
// ==========================================

app.get(
  "/api/cart",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const cart = await getCustomerCart(request.currentUser!.id);
      response.json({ cart });
    } catch (error) {
      next(error);
    }
  },
);

app.post(
  "/api/cart/items",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const { productId, size, color, quantity } = request.body as {
        productId?: string;
        size?: string;
        color?: string;
        quantity?: number;
      };
      if (!productId || typeof quantity !== "number" || quantity <= 0) {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Product and positive quantity are required",
        });
        return;
      }
      const product = await getCatalogProductById(productId);
      if (!product || product.status !== "ACTIVE") {
        response
          .status(404)
          .json({ code: "PRODUCT_NOT_FOUND", message: "Product not found" });
        return;
      }
      const chosenSize = size || product.sizes[0] || "M";
      const chosenColor = color || product.colors[0] || "Đen";
      const variant =
        product.variants.find(
          (v) => v.size === chosenSize && v.color === chosenColor,
        ) ??
        product.variants.find((v) => v.size === chosenSize) ??
        product.variants[0];

      if (variant && variant.stockQuantity < quantity) {
        response.status(400).json({
          code: "INSUFFICIENT_STOCK",
          message: "Insufficient stock for the selected variant",
        });
        return;
      }

      const cart = await upsertCartItem(request.currentUser!.id, {
        productId: product.id,
        variantId: variant?.id ?? product.id,
        productNameSnapshot: product.name.vi,
        size: chosenSize,
        color: chosenColor,
        unitPrice: product.price,
        quantity,
      });
      response.status(201).json({ cart });
    } catch (error) {
      next(error);
    }
  },
);

app.patch(
  "/api/cart/items/:id",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const itemId = String(request.params.id);
      const { quantity } = request.body as { quantity?: number };
      if (typeof quantity !== "number") {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Quantity is required",
        });
        return;
      }
      const cart = await updateCartItemQuantity(
        request.currentUser!.id,
        itemId,
        quantity,
      );
      response.json({ cart });
    } catch (error) {
      next(error);
    }
  },
);

app.delete(
  "/api/cart/items/:id",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const itemId = String(request.params.id);
      const cart = await removeCartItem(request.currentUser!.id, itemId);
      response.json({ cart });
    } catch (error) {
      next(error);
    }
  },
);

app.delete(
  "/api/cart",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      await clearCustomerCart(request.currentUser!.id);
      const cart = await getCustomerCart(request.currentUser!.id);
      response.json({ cart });
    } catch (error) {
      next(error);
    }
  },
);

// ==========================================
// 4. ORDER SERVICE (/api/orders/* & /api/admin/orders/*)
// ==========================================

app.get(
  "/api/orders",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const currentUser = request.currentUser!;
      const orders = await listOrdersByCustomer(currentUser.id);
      response.json({ orders });
    } catch (error) {
      next(error);
    }
  },
);

app.get(
  "/api/orders/:id",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const order = await getOrderById(String(request.params.id));
      if (!order) {
        response
          .status(404)
          .json({ code: "ORDER_NOT_FOUND", message: "Order not found" });
        return;
      }
      const currentUser = request.currentUser!;
      if (
        currentUser.role !== "ADMIN" &&
        order.customerId !== currentUser.id
      ) {
        response
          .status(403)
          .json({ code: "FORBIDDEN", message: "Access denied" });
        return;
      }
      response.json({ order });
    } catch (error) {
      next(error);
    }
  },
);

app.post(
  "/api/orders",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const currentUser = request.currentUser!;
      const idempotencyKey =
        request.header("idempotency-key") ??
        (request.body as { idempotencyKey?: string }).idempotencyKey;

      const { receiverName, receiverPhone, shippingAddress, items } =
        request.body as {
          receiverName?: string;
          receiverPhone?: string;
          shippingAddress?: string;
          items?: Array<{
            productId: string;
            size: string;
            color: string;
            quantity: number;
          }>;
        };

      if (
        !receiverName?.trim() ||
        !receiverPhone?.trim() ||
        !isValidPhone(receiverPhone) ||
        !shippingAddress?.trim()
      ) {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message:
            "Valid receiver name, phone number (8-15 digits) and shipping address are required",
        });
        return;
      }

      // Determine items from Cart Service or request payload
      let checkoutItems = Array.isArray(items) && items.length > 0 ? items : [];
      if (checkoutItems.length === 0) {
        const cart = await getCustomerCart(currentUser.id);
        checkoutItems = cart.items.map((i) => ({
          productId: i.productId,
          size: i.size,
          color: i.color,
          quantity: i.quantity,
        }));
      }

      if (checkoutItems.length === 0) {
        response.status(400).json({
          code: "EMPTY_CART",
          message: "Cannot place order with an empty cart",
        });
        return;
      }

      // Verify stock and price with Catalog Service
      const verification = await verifyAndDeductStock(checkoutItems);
      if (!verification.ok) {
        response.status(400).json({
          code: verification.code,
          productId: verification.productId,
          message:
            verification.code === "INSUFFICIENT_STOCK"
              ? "Insufficient stock for one or more products"
              : "Product is no longer available",
        });
        return;
      }

      const order = await createOrderRecord({
        customerId: currentUser.id,
        receiverName,
        receiverPhone,
        shippingAddress,
        idempotencyKey,
        items: checkoutItems.map((item, idx) => ({
          productId: item.productId,
          variantId: verification.snapshots[idx].variantId,
          productNameSnapshot: verification.snapshots[idx].nameVi,
          size: item.size,
          color: item.color,
          unitPrice: verification.snapshots[idx].unitPrice,
          quantity: item.quantity,
        })),
      });

      await clearCustomerCart(currentUser.id);

      // Publish ORDER_CREATED event to Notification Service asynchronously
      void publishNotificationEvent({
        recipientId: currentUser.id,
        eventType: "ORDER_CREATED",
        titleVi: `Đơn hàng ${order.orderCode} đã được tạo`,
        titleEn: `Order ${order.orderCode} created`,
        messageVi: `Đơn hàng ${order.orderCode} của bạn đang ở trạng thái Chờ xử lý.`,
        messageEn: `Your order ${order.orderCode} has been placed and is Pending.`,
      });

      response.status(201).json({ order });
    } catch (error) {
      next(error);
    }
  },
);

app.post(
  "/api/orders/:id/cancel",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const orderId = String(request.params.id);
      const order = await getOrderById(orderId);
      if (!order) {
        response
          .status(404)
          .json({ code: "ORDER_NOT_FOUND", message: "Order not found" });
        return;
      }
      const currentUser = request.currentUser!;
      if (
        currentUser.role !== "ADMIN" &&
        order.customerId !== currentUser.id
      ) {
        response
          .status(403)
          .json({ code: "FORBIDDEN", message: "Access denied" });
        return;
      }
      if (
        !isValidOrderTransition(order.status, "CANCELLED", currentUser.role)
      ) {
        response.status(400).json({
          code: "INVALID_ORDER_TRANSITION",
          message: "Only PENDING orders can be cancelled",
        });
        return;
      }
      const updated = await transitionOrderStatus(orderId, "CANCELLED");
      if (updated) {
        void publishNotificationEvent({
          recipientId: updated.customerId,
          eventType: "ORDER_CANCELLED",
          titleVi: `Đơn hàng ${updated.orderCode} đã hủy`,
          titleEn: `Order ${updated.orderCode} cancelled`,
          messageVi: `Đơn hàng ${updated.orderCode} đã được chuyển sang trạng thái Đã hủy.`,
          messageEn: `Order ${updated.orderCode} has been cancelled.`,
        });
      }
      response.json({ order: updated });
    } catch (error) {
      next(error);
    }
  },
);

app.get(
  "/api/admin/orders",
  requireAuth,
  requireAdmin,
  async (_request, response, next) => {
    try {
      const orders = await listAllOrdersForAdmin();
      response.json({ orders });
    } catch (error) {
      next(error);
    }
  },
);

app.patch(
  "/api/admin/orders/:id/status",
  requireAuth,
  requireAdmin,
  async (request, response, next) => {
    try {
      const orderId = String(request.params.id);
      const nextStatus = (request.body as { status?: OrderStatus }).status;
      if (
        nextStatus !== "PENDING" &&
        nextStatus !== "SHIPPING" &&
        nextStatus !== "COMPLETED" &&
        nextStatus !== "CANCELLED"
      ) {
        response.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Invalid order status",
        });
        return;
      }
      const order = await getOrderById(orderId);
      if (!order) {
        response
          .status(404)
          .json({ code: "ORDER_NOT_FOUND", message: "Order not found" });
        return;
      }
      if (order.status === nextStatus) {
        response.json({ order });
        return;
      }
      if (!isValidOrderTransition(order.status, nextStatus, "ADMIN")) {
        response.status(400).json({
          code: "INVALID_ORDER_TRANSITION",
          message: `Cannot transition order from ${order.status} to ${nextStatus}`,
        });
        return;
      }
      const updated = await transitionOrderStatus(orderId, nextStatus);
      if (updated) {
        const eventType =
          nextStatus === "SHIPPING"
            ? "ORDER_SHIPPING"
            : nextStatus === "COMPLETED"
              ? "ORDER_COMPLETED"
              : "ORDER_CANCELLED";
        void publishNotificationEvent({
          recipientId: updated.customerId,
          eventType,
          titleVi: `Cập nhật đơn hàng ${updated.orderCode}`,
          titleEn: `Order ${updated.orderCode} updated`,
          messageVi:
            nextStatus === "SHIPPING"
              ? `Đơn hàng ${updated.orderCode} đang được giao đến bạn.`
              : nextStatus === "COMPLETED"
                ? `Đơn hàng ${updated.orderCode} đã giao thành công. Bạn có thể đánh giá sản phẩm ngay!`
                : `Đơn hàng ${updated.orderCode} đã bị hủy.`,
          messageEn:
            nextStatus === "SHIPPING"
              ? `Your order ${updated.orderCode} is now shipping.`
              : nextStatus === "COMPLETED"
                ? `Your order ${updated.orderCode} is completed. You can now review the products!`
                : `Your order ${updated.orderCode} has been cancelled.`,
        });
      }
      response.json({ order: updated });
    } catch (error) {
      next(error);
    }
  },
);

// ==========================================
// 5. NOTIFICATION SERVICE (/api/notifications/*)
// ==========================================

app.get(
  "/api/notifications",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const notifications = await listNotificationsByRecipient(
        request.currentUser!.id,
      );
      response.json({ notifications });
    } catch (error) {
      next(error);
    }
  },
);

app.patch(
  "/api/notifications/:id/read",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      await markNotificationRead(
        String(request.params.id),
        request.currentUser!.id,
      );
      response.json({ ok: true });
    } catch (error) {
      next(error);
    }
  },
);

app.post(
  "/api/notifications/read-all",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      await markAllNotificationsRead(request.currentUser!.id);
      response.json({ ok: true });
    } catch (error) {
      next(error);
    }
  },
);

app.use(
  (
    error: unknown,
    _request: Request,
    response: Response,
    _next: NextFunction,
  ) => {
    if ((error as { type?: string }).type === "entity.too.large") {
      response.status(413).json({
        code: "PAYLOAD_TOO_LARGE",
        message: "File is larger than 5 MB",
      });
      return;
    }
    console.error(error);
    response
      .status(500)
      .json({ code: "INTERNAL_ERROR", message: "Internal server error" });
  },
);

try {
  await checkDatabaseConnection();
  await seedAdmin();
  const demoCustomer = await seedDefaultCustomer();
  await ensureCatalogSchemaAndSeed();
  await ensureCartSchema();
  await ensureOrderSchema();
  await ensureNotificationSchema();
  await ensureDemoOrdersForCustomer(
    demoCustomer.id,
    demoCustomer.fullName,
    demoCustomer.phone,
  );
  app.listen(port, () => {
    console.log(`Fashion House API Gateway listening on http://localhost:${port}`);
  });
} catch (error) {
  console.error("Unable to start Fashion House services:", error);
  await closeDatabase();
  process.exitCode = 1;
}
