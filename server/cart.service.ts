import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isPostgresConnected, pool } from "./store.js";

export interface StoredCartItem {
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

export interface StoredCart {
  id: string;
  customerId: string;
  items: StoredCartItem[];
  totalQuantity: number;
  subtotal: number;
  updatedAt: string;
}

interface CartRow {
  id: string;
  customer_id: string;
  updated_at: Date;
}

interface CartItemRow {
  id: string;
  cart_id: string;
  product_id: string;
  variant_id: string;
  product_name_snapshot: string;
  size: string;
  color: string;
  unit_price: string | number;
  quantity: number;
}

const DATA_DIR = path.resolve(process.cwd(), "server", "data");
const CARTS_JSON_PATH = path.join(DATA_DIR, "carts.json");

function readLocalCarts(): StoredCart[] {
  try {
    if (existsSync(CARTS_JSON_PATH)) {
      return JSON.parse(readFileSync(CARTS_JSON_PATH, "utf8")) as StoredCart[];
    }
  } catch {
    // ignore
  }
  return [];
}

function writeLocalCarts(carts: StoredCart[]): void {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(CARTS_JSON_PATH, JSON.stringify(carts, null, 2), "utf8");
}

function recalcLocalCart(cart: StoredCart): StoredCart {
  cart.totalQuantity = cart.items.reduce((s, i) => s + i.quantity, 0);
  cart.subtotal = cart.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  cart.updatedAt = new Date().toISOString();
  return cart;
}

export async function ensureCartSchema(): Promise<void> {
  if (!isPostgresConnected) return;
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS cart_service;

    CREATE TABLE IF NOT EXISTS cart_service.carts (
      id UUID PRIMARY KEY,
      customer_id UUID NOT NULL UNIQUE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS cart_service.cart_items (
      id UUID PRIMARY KEY,
      cart_id UUID NOT NULL REFERENCES cart_service.carts(id) ON DELETE CASCADE,
      product_id UUID NOT NULL,
      variant_id UUID NOT NULL,
      product_name_snapshot VARCHAR(160) NOT NULL,
      size VARCHAR(20) NOT NULL,
      color VARCHAR(50) NOT NULL,
      unit_price BIGINT NOT NULL CHECK (unit_price >= 0),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      UNIQUE (cart_id, variant_id)
    );
  `);
}

async function getOrCreateCartRow(customerId: string): Promise<CartRow> {
  const existing = await pool.query<CartRow>(
    `SELECT id, customer_id, updated_at
     FROM cart_service.carts
     WHERE customer_id = $1`,
    [customerId],
  );
  if (existing.rows[0]) {
    return existing.rows[0];
  }
  const created = await pool.query<CartRow>(
    `INSERT INTO cart_service.carts (id, customer_id)
     VALUES ($1, $2)
     ON CONFLICT (customer_id) DO UPDATE SET updated_at = now()
     RETURNING id, customer_id, updated_at`,
    [randomUUID(), customerId],
  );
  return created.rows[0];
}

export async function getCustomerCart(customerId: string): Promise<StoredCart> {
  if (!isPostgresConnected) {
    const carts = readLocalCarts();
    let found = carts.find((c) => c.customerId === customerId);
    if (!found) {
      found = {
        id: randomUUID(),
        customerId,
        items: [],
        totalQuantity: 0,
        subtotal: 0,
        updatedAt: new Date().toISOString(),
      };
      carts.push(found);
      writeLocalCarts(carts);
    }
    return recalcLocalCart(found);
  }

  const cartRow = await getOrCreateCartRow(customerId);
  const itemsResult = await pool.query<CartItemRow>(
    `SELECT id, cart_id, product_id, variant_id, product_name_snapshot, size, color, unit_price, quantity
     FROM cart_service.cart_items
     WHERE cart_id = $1
     ORDER BY product_name_snapshot ASC`,
    [cartRow.id],
  );

  const items: StoredCartItem[] = itemsResult.rows.map((row) => ({
    id: row.id,
    cartId: row.cart_id,
    productId: row.product_id,
    variantId: row.variant_id,
    productNameSnapshot: row.product_name_snapshot,
    size: row.size,
    color: row.color,
    unitPrice: Number(row.unit_price),
    quantity: row.quantity,
  }));

  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );

  return {
    id: cartRow.id,
    customerId: cartRow.customer_id,
    items,
    totalQuantity,
    subtotal,
    updatedAt: cartRow.updated_at.toISOString(),
  };
}

export async function upsertCartItem(
  customerId: string,
  input: {
    productId: string;
    variantId: string;
    productNameSnapshot: string;
    size: string;
    color: string;
    unitPrice: number;
    quantity: number;
  },
): Promise<StoredCart> {
  if (!isPostgresConnected) {
    const carts = readLocalCarts();
    let cart = carts.find((c) => c.customerId === customerId);
    if (!cart) {
      cart = {
        id: randomUUID(),
        customerId,
        items: [],
        totalQuantity: 0,
        subtotal: 0,
        updatedAt: new Date().toISOString(),
      };
      carts.push(cart);
    }
    const existing = cart.items.find(
      (i) =>
        i.variantId === input.variantId ||
        (i.productId === input.productId &&
          i.size === input.size &&
          i.color === input.color),
    );
    if (existing) {
      existing.quantity += Math.max(1, Math.round(input.quantity));
      existing.unitPrice = Math.max(0, Math.round(input.unitPrice));
    } else {
      cart.items.push({
        id: randomUUID(),
        cartId: cart.id,
        productId: input.productId,
        variantId: input.variantId,
        productNameSnapshot: input.productNameSnapshot,
        size: input.size,
        color: input.color,
        unitPrice: Math.max(0, Math.round(input.unitPrice)),
        quantity: Math.max(1, Math.round(input.quantity)),
      });
    }
    recalcLocalCart(cart);
    writeLocalCarts(carts);
    return cart;
  }

  const cartRow = await getOrCreateCartRow(customerId);
  await pool.query(
    `INSERT INTO cart_service.cart_items
      (id, cart_id, product_id, variant_id, product_name_snapshot, size, color, unit_price, quantity)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (cart_id, variant_id)
     DO UPDATE SET
       quantity = cart_service.cart_items.quantity + EXCLUDED.quantity,
       unit_price = EXCLUDED.unit_price,
       product_name_snapshot = EXCLUDED.product_name_snapshot`,
    [
      randomUUID(),
      cartRow.id,
      input.productId,
      input.variantId,
      input.productNameSnapshot,
      input.size,
      input.color,
      Math.max(0, Math.round(input.unitPrice)),
      Math.max(1, Math.round(input.quantity)),
    ],
  );
  await pool.query(
    `UPDATE cart_service.carts SET updated_at = now() WHERE id = $1`,
    [cartRow.id],
  );
  return getCustomerCart(customerId);
}

export async function updateCartItemQuantity(
  customerId: string,
  itemId: string,
  quantity: number,
): Promise<StoredCart> {
  if (!isPostgresConnected) {
    const carts = readLocalCarts();
    const cart = carts.find((c) => c.customerId === customerId);
    if (!cart) return getCustomerCart(customerId);
    if (quantity <= 0) {
      cart.items = cart.items.filter((i) => i.id !== itemId);
    } else {
      const item = cart.items.find((i) => i.id === itemId);
      if (item) item.quantity = Math.round(quantity);
    }
    recalcLocalCart(cart);
    writeLocalCarts(carts);
    return cart;
  }

  const cartRow = await getOrCreateCartRow(customerId);
  if (quantity <= 0) {
    await pool.query(
      `DELETE FROM cart_service.cart_items WHERE id = $1 AND cart_id = $2`,
      [itemId, cartRow.id],
    );
  } else {
    await pool.query(
      `UPDATE cart_service.cart_items
       SET quantity = $3
       WHERE id = $1 AND cart_id = $2`,
      [itemId, cartRow.id, Math.round(quantity)],
    );
  }
  await pool.query(
    `UPDATE cart_service.carts SET updated_at = now() WHERE id = $1`,
    [cartRow.id],
  );
  return getCustomerCart(customerId);
}

export async function removeCartItem(
  customerId: string,
  itemId: string,
): Promise<StoredCart> {
  return updateCartItemQuantity(customerId, itemId, 0);
}

export async function clearCustomerCart(customerId: string): Promise<void> {
  if (!isPostgresConnected) {
    const carts = readLocalCarts();
    const cart = carts.find((c) => c.customerId === customerId);
    if (cart) {
      cart.items = [];
      recalcLocalCart(cart);
      writeLocalCarts(carts);
    }
    return;
  }

  const cartRow = await getOrCreateCartRow(customerId);
  await pool.query(`DELETE FROM cart_service.cart_items WHERE cart_id = $1`, [
    cartRow.id,
  ]);
  await pool.query(
    `UPDATE cart_service.carts SET updated_at = now() WHERE id = $1`,
    [cartRow.id],
  );
}
