import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isPostgresConnected, pool } from "./store.js";
import { isValidPhone, normalizePhone, phoneCheckSql } from "./validation.js";

export type OrderStatus = "PENDING" | "SHIPPING" | "COMPLETED" | "CANCELLED";

export interface StoredOrderItem {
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

export interface StoredOrder {
  id: string;
  orderCode: string;
  customerId: string;
  receiverName: string;
  receiverPhone: string;
  shippingAddress: string;
  subtotal: number;
  status: OrderStatus;
  idempotencyKey?: string;
  items: StoredOrderItem[];
  createdAt: string;
  updatedAt: string;
  cancelledAt?: string;
}

interface OrderRow {
  id: string;
  order_code: string;
  customer_id: string;
  receiver_name: string;
  receiver_phone: string;
  shipping_address: string;
  subtotal: string | number;
  status: OrderStatus;
  idempotency_key: string | null;
  created_at: Date;
  updated_at: Date;
  cancelled_at: Date | null;
}

interface OrderItemRow {
  id: string;
  order_id: string;
  product_id: string;
  variant_id: string;
  product_name_snapshot: string;
  size: string;
  color: string;
  unit_price: string | number;
  quantity: number;
}

const DATA_DIR = path.resolve(process.cwd(), "server", "data");
const ORDERS_JSON_PATH = path.join(DATA_DIR, "orders.json");

function readLocalOrders(): StoredOrder[] {
  try {
    if (existsSync(ORDERS_JSON_PATH)) {
      return JSON.parse(
        readFileSync(ORDERS_JSON_PATH, "utf8"),
      ) as StoredOrder[];
    }
  } catch {
    // ignore
  }
  return [];
}

function writeLocalOrders(orders: StoredOrder[]): void {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(ORDERS_JSON_PATH, JSON.stringify(orders, null, 2), "utf8");
}

export async function ensureOrderSchema(): Promise<void> {
  if (!isPostgresConnected) return;
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS order_service;

    CREATE TABLE IF NOT EXISTS order_service.orders (
      id UUID PRIMARY KEY,
      order_code VARCHAR(20) NOT NULL DEFAULT '',
      customer_id UUID NOT NULL,
      receiver_name VARCHAR(100) NOT NULL,
      receiver_phone VARCHAR(20) NOT NULL CHECK (${phoneCheckSql("receiver_phone")}),
      shipping_address TEXT NOT NULL,
      subtotal BIGINT NOT NULL CHECK (subtotal >= 0),
      status VARCHAR(10) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'SHIPPING', 'COMPLETED', 'CANCELLED')),
      idempotency_key VARCHAR(120) UNIQUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      cancelled_at TIMESTAMPTZ
    );

    ALTER TABLE order_service.orders
      ADD COLUMN IF NOT EXISTS order_code VARCHAR(20) NOT NULL DEFAULT '';
    ALTER TABLE order_service.orders
      ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(120);
    -- Migrate databases created with the old 10-digit rule (idempotent).
    ALTER TABLE order_service.orders ALTER COLUMN receiver_phone TYPE VARCHAR(20);
    ALTER TABLE order_service.orders DROP CONSTRAINT IF EXISTS orders_receiver_phone_check;
    ALTER TABLE order_service.orders ADD CONSTRAINT orders_receiver_phone_check
      CHECK (${phoneCheckSql("receiver_phone")});

    CREATE TABLE IF NOT EXISTS order_service.order_items (
      id UUID PRIMARY KEY,
      order_id UUID NOT NULL REFERENCES order_service.orders(id) ON DELETE CASCADE,
      product_id UUID NOT NULL,
      variant_id UUID NOT NULL,
      product_name_snapshot VARCHAR(160) NOT NULL,
      size VARCHAR(20) NOT NULL,
      color VARCHAR(50) NOT NULL,
      unit_price BIGINT NOT NULL CHECK (unit_price >= 0),
      quantity INTEGER NOT NULL CHECK (quantity > 0)
    );
  `);
}

export async function ensureDemoOrdersForCustomer(
  customerId: string,
  customerName: string,
  customerPhone: string,
): Promise<void> {
  const validPhone = isValidPhone(customerPhone)
    ? normalizePhone(customerPhone)
    : "0901234567";

  if (!isPostgresConnected) {
    const orders = readLocalOrders();
    if (orders.some((o) => o.customerId === customerId)) return;
    const completedOrderId = randomUUID();
    const pendingOrderId = randomUUID();
    const now = Date.now();
    orders.push(
      {
        id: pendingOrderId,
        orderCode: "#DH0006",
        customerId,
        receiverName: customerName,
        receiverPhone: validPhone,
        shippingAddress: "123 Nguyễn Huệ, Quận 1, TP.HCM",
        subtotal: 549000,
        status: "PENDING",
        items: [
          {
            id: randomUUID(),
            orderId: pendingOrderId,
            productId: "11111111-1111-4111-8111-111111111105",
            variantId: "11111111-1111-4111-8111-111111111105",
            productNameSnapshot: "Quần suông cạp cao",
            size: "L",
            color: "Xanh navy",
            unitPrice: 549000,
            quantity: 1,
          },
        ],
        createdAt: new Date(now - 86400000).toISOString(),
        updatedAt: new Date(now - 86400000).toISOString(),
      },
      {
        id: completedOrderId,
        orderCode: "#DH0001",
        customerId,
        receiverName: customerName,
        receiverPhone: validPhone,
        shippingAddress: "123 Nguyễn Huệ, Quận 1, TP.HCM",
        subtotal: 1479000,
        status: "COMPLETED",
        items: [
          {
            id: randomUUID(),
            orderId: completedOrderId,
            productId: "11111111-1111-4111-8111-111111111101",
            variantId: "11111111-1111-4111-8111-111111111101",
            productNameSnapshot: "Bộ linen thanh lịch",
            size: "M",
            color: "Be",
            unitPrice: 890000,
            quantity: 1,
          },
          {
            id: randomUUID(),
            orderId: completedOrderId,
            productId: "11111111-1111-4111-8111-111111111102",
            variantId: "11111111-1111-4111-8111-111111111102",
            productNameSnapshot: "Áo lụa cổ đổ",
            size: "M",
            color: "Trắng",
            unitPrice: 589000,
            quantity: 1,
          },
        ],
        createdAt: new Date(now - 86400000 * 7).toISOString(),
        updatedAt: new Date(now - 86400000 * 5).toISOString(),
      },
    );
    writeLocalOrders(orders);
    return;
  }

  const existing = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM order_service.orders WHERE customer_id = $1`,
    [customerId],
  );
  if (Number(existing.rows[0]?.count ?? "0") > 0) {
    return;
  }

  const completedOrderId = randomUUID();
  const pendingOrderId = randomUUID();

  await pool.query(
    `INSERT INTO order_service.orders
      (id, order_code, customer_id, receiver_name, receiver_phone, shipping_address, subtotal, status, created_at)
     VALUES
      ($1, '#DH0001', $2, $3, $4, '123 Nguyễn Huệ, Quận 1, TP.HCM', 1479000, 'COMPLETED', now() - interval '7 days'),
      ($5, '#DH0006', $2, $3, $4, '123 Nguyễn Huệ, Quận 1, TP.HCM', 549000, 'PENDING', now() - interval '1 day')`,
    [completedOrderId, customerId, customerName, validPhone, pendingOrderId],
  );

  await pool.query(
    `INSERT INTO order_service.order_items
      (id, order_id, product_id, variant_id, product_name_snapshot, size, color, unit_price, quantity)
     VALUES
      ($1, $2, '11111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111101', 'Bộ linen thanh lịch', 'M', 'Be', 890000, 1),
      ($3, $2, '11111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111102', 'Áo lụa cổ đổ', 'M', 'Trắng', 589000, 1),
      ($4, $5, '11111111-1111-4111-8111-111111111105', '11111111-1111-4111-8111-111111111105', 'Quần suông cạp cao', 'L', 'Xanh navy', 549000, 1)`,
    [
      randomUUID(),
      completedOrderId,
      randomUUID(),
      randomUUID(),
      pendingOrderId,
    ],
  );
}

async function hydrateOrders(orderRows: OrderRow[]): Promise<StoredOrder[]> {
  if (orderRows.length === 0) return [];
  const orderIds = orderRows.map((r) => r.id);
  const itemsResult = await pool.query<OrderItemRow>(
    `SELECT id, order_id, product_id, variant_id, product_name_snapshot, size, color, unit_price, quantity
     FROM order_service.order_items
     WHERE order_id = ANY($1::uuid[])`,
    [orderIds],
  );

  const itemsByOrder = new Map<string, StoredOrderItem[]>();
  for (const item of itemsResult.rows) {
    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push({
      id: item.id,
      orderId: item.order_id,
      productId: item.product_id,
      variantId: item.variant_id,
      productNameSnapshot: item.product_name_snapshot,
      size: item.size,
      color: item.color,
      unitPrice: Number(item.unit_price),
      quantity: item.quantity,
    });
    itemsByOrder.set(item.order_id, list);
  }

  return orderRows.map((row, index) => ({
    id: row.id,
    orderCode:
      row.order_code ||
      `#DH${String(orderRows.length - index).padStart(4, "0")}`,
    customerId: row.customer_id,
    receiverName: row.receiver_name,
    receiverPhone: row.receiver_phone,
    shippingAddress: row.shipping_address,
    subtotal: Number(row.subtotal),
    status: row.status,
    items: itemsByOrder.get(row.id) ?? [],
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    cancelledAt: row.cancelled_at ? row.cancelled_at.toISOString() : undefined,
  }));
}

export async function listOrdersByCustomer(
  customerId: string,
): Promise<StoredOrder[]> {
  if (!isPostgresConnected) {
    return readLocalOrders()
      .filter((o) => o.customerId === customerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  const result = await pool.query<OrderRow>(
    `SELECT id, order_code, customer_id, receiver_name, receiver_phone, shipping_address,
            subtotal, status, idempotency_key, created_at, updated_at, cancelled_at
     FROM order_service.orders
     WHERE customer_id = $1
     ORDER BY created_at DESC`,
    [customerId],
  );
  return hydrateOrders(result.rows);
}

export async function listAllOrdersForAdmin(): Promise<StoredOrder[]> {
  if (!isPostgresConnected) {
    return readLocalOrders().sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }

  const result = await pool.query<OrderRow>(
    `SELECT id, order_code, customer_id, receiver_name, receiver_phone, shipping_address,
            subtotal, status, idempotency_key, created_at, updated_at, cancelled_at
     FROM order_service.orders
     ORDER BY created_at DESC`,
  );
  return hydrateOrders(result.rows);
}

export async function getOrderById(
  orderId: string,
): Promise<StoredOrder | undefined> {
  if (!isPostgresConnected) {
    return readLocalOrders().find((o) => o.id === orderId);
  }

  const result = await pool.query<OrderRow>(
    `SELECT id, order_code, customer_id, receiver_name, receiver_phone, shipping_address,
            subtotal, status, idempotency_key, created_at, updated_at, cancelled_at
     FROM order_service.orders
     WHERE id = $1`,
    [orderId],
  );
  const hydrated = await hydrateOrders(result.rows);
  return hydrated[0];
}

export async function getOrderByIdempotencyKey(
  idempotencyKey: string,
): Promise<StoredOrder | undefined> {
  if (!isPostgresConnected) {
    return readLocalOrders().find((o) => o.idempotencyKey === idempotencyKey);
  }

  const result = await pool.query<OrderRow>(
    `SELECT id, order_code, customer_id, receiver_name, receiver_phone, shipping_address,
            subtotal, status, idempotency_key, created_at, updated_at, cancelled_at
     FROM order_service.orders
     WHERE idempotency_key = $1`,
    [idempotencyKey],
  );
  const hydrated = await hydrateOrders(result.rows);
  return hydrated[0];
}

export async function createOrderRecord(input: {
  customerId: string;
  receiverName: string;
  receiverPhone: string;
  shippingAddress: string;
  idempotencyKey?: string;
  items: Array<{
    productId: string;
    variantId: string;
    productNameSnapshot: string;
    size: string;
    color: string;
    unitPrice: number;
    quantity: number;
  }>;
}): Promise<StoredOrder> {
  if (input.idempotencyKey) {
    const existing = await getOrderByIdempotencyKey(input.idempotencyKey);
    if (existing) return existing;
  }

  const orderId = randomUUID();
  const subtotal = input.items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );

  if (!isPostgresConnected) {
    const orders = readLocalOrders();
    const orderCode = `#DH${String(orders.length + 10).padStart(4, "0")}`;
    const now = new Date().toISOString();
    const created: StoredOrder = {
      id: orderId,
      orderCode,
      customerId: input.customerId,
      receiverName: input.receiverName.trim(),
      receiverPhone: input.receiverPhone.trim(),
      shippingAddress: input.shippingAddress.trim(),
      subtotal,
      status: "PENDING",
      idempotencyKey: input.idempotencyKey,
      items: input.items.map((item) => ({
        id: randomUUID(),
        orderId,
        productId: item.productId,
        variantId: item.variantId,
        productNameSnapshot: item.productNameSnapshot,
        size: item.size,
        color: item.color,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
      })),
      createdAt: now,
      updatedAt: now,
    };
    orders.unshift(created);
    writeLocalOrders(orders);
    return created;
  }

  const countRes = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM order_service.orders`,
  );
  const nextNumber = Number(countRes.rows[0]?.count ?? "0") + 10;
  const orderCode = `#DH${String(nextNumber).padStart(4, "0")}`;

  await pool.query(
    `INSERT INTO order_service.orders
      (id, order_code, customer_id, receiver_name, receiver_phone, shipping_address, subtotal, status, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING', $8)`,
    [
      orderId,
      orderCode,
      input.customerId,
      input.receiverName.trim(),
      input.receiverPhone.trim(),
      input.shippingAddress.trim(),
      subtotal,
      input.idempotencyKey ?? null,
    ],
  );

  for (const item of input.items) {
    await pool.query(
      `INSERT INTO order_service.order_items
        (id, order_id, product_id, variant_id, product_name_snapshot, size, color, unit_price, quantity)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        randomUUID(),
        orderId,
        item.productId,
        item.variantId,
        item.productNameSnapshot,
        item.size,
        item.color,
        item.unitPrice,
        item.quantity,
      ],
    );
  }

  const created = await getOrderById(orderId);
  if (!created) throw new Error("Failed to load created order");
  return created;
}

export function isValidOrderTransition(
  current: OrderStatus,
  next: OrderStatus,
  byRole: "CUSTOMER" | "ADMIN",
): boolean {
  if (byRole === "CUSTOMER") {
    return current === "PENDING" && next === "CANCELLED";
  }
  if (current === "PENDING") {
    return next === "SHIPPING" || next === "CANCELLED";
  }
  if (current === "SHIPPING") {
    return next === "COMPLETED";
  }
  return false;
}

export async function transitionOrderStatus(
  orderId: string,
  nextStatus: OrderStatus,
): Promise<StoredOrder | undefined> {
  if (!isPostgresConnected) {
    const orders = readLocalOrders();
    const target = orders.find((o) => o.id === orderId);
    if (!target) return undefined;
    target.status = nextStatus;
    target.updatedAt = new Date().toISOString();
    if (nextStatus === "CANCELLED") {
      target.cancelledAt = target.updatedAt;
    }
    writeLocalOrders(orders);
    return target;
  }

  await pool.query(
    `UPDATE order_service.orders
     SET status = $2,
         updated_at = now(),
         cancelled_at = CASE WHEN $2 = 'CANCELLED' THEN now() ELSE cancelled_at END
     WHERE id = $1`,
    [orderId, nextStatus],
  );
  return getOrderById(orderId);
}

export async function findCompletedOrdersForCustomerProduct(
  customerId: string,
  productId: string,
): Promise<Array<{ orderId: string; orderCode: string; createdAt: string }>> {
  if (!isPostgresConnected) {
    return readLocalOrders()
      .filter(
        (o) =>
          o.customerId === customerId &&
          o.status === "COMPLETED" &&
          o.items.some((i) => i.productId === productId),
      )
      .map((o) => ({
        orderId: o.id,
        orderCode: o.orderCode,
        createdAt: o.createdAt,
      }));
  }

  const result = await pool.query<{
    id: string;
    order_code: string;
    created_at: Date;
  }>(
    `SELECT DISTINCT o.id, o.order_code, o.created_at
     FROM order_service.orders o
     JOIN order_service.order_items oi ON oi.order_id = o.id
     WHERE o.customer_id = $1
       AND o.status = 'COMPLETED'
       AND oi.product_id = $2
     ORDER BY o.created_at DESC`,
    [customerId, productId],
  );
  return result.rows.map((r) => ({
    orderId: r.id,
    orderCode: r.order_code || "#DH",
    createdAt: r.created_at.toISOString(),
  }));
}
