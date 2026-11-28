import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Pool, type PoolClient } from "pg";
import {
  hashPassword,
  type StoredUser,
  type UserRole,
  type UserStatus,
} from "./auth.js";
import { normalizePhone, phoneCheckSql } from "./validation.js";

const databaseUrl = process.env.DATABASE_URL;
const DATA_DIR = path.resolve(process.cwd(), "server", "data");
const USERS_JSON_PATH = path.join(DATA_DIR, "users.json");

export const pool = new Pool({
  connectionString:
    databaseUrl ??
    "postgresql://fashion_house:fashion_house_dev@localhost:5432/fashion_house",
  connectionTimeoutMillis: 2500,
});

export let isPostgresConnected = false;

interface UserRow {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  password_hash: string;
  role: UserRole;
  status: UserStatus;
  created_at: Date;
}

function toStoredUser(row: UserRow): StoredUser {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    passwordHash: row.password_hash,
    role: row.role,
    status: row.status,
    createdAt: row.created_at.toISOString(),
  };
}

function readLocalUsers(): StoredUser[] {
  try {
    if (!existsSync(USERS_JSON_PATH)) return [];
    const raw = JSON.parse(readFileSync(USERS_JSON_PATH, "utf8")) as Array<
      Record<string, unknown>
    >;
    return raw.map((item) => ({
      id: String(item.id ?? randomUUID()),
      fullName: String(item.fullName ?? item.name ?? "User"),
      email: String(item.email ?? "").toLowerCase(),
      phone: String(item.phone ?? "0900000000"),
      passwordHash: String(item.passwordHash ?? ""),
      role: item.role === "ADMIN" ? "ADMIN" : "CUSTOMER",
      status: item.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVE",
      createdAt: String(item.createdAt ?? new Date().toISOString()),
    }));
  } catch {
    return [];
  }
}

function writeLocalUsers(users: StoredUser[]): void {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(USERS_JSON_PATH, JSON.stringify(users, null, 2), "utf8");
}

export async function checkDatabaseConnection(): Promise<void> {
  try {
    await pool.query("SELECT 1");
    await pool.query(`
      CREATE SCHEMA IF NOT EXISTS identity_service;
      CREATE TABLE IF NOT EXISTS identity_service.users (
        id UUID PRIMARY KEY,
        full_name VARCHAR(50) NOT NULL,
        email VARCHAR(254) NOT NULL UNIQUE,
        phone VARCHAR(20) NOT NULL UNIQUE CHECK (${phoneCheckSql("phone")}),
        password_hash TEXT NOT NULL,
        role VARCHAR(10) NOT NULL CHECK (role IN ('CUSTOMER', 'ADMIN')),
        status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE'
          CHECK (status IN ('ACTIVE', 'SUSPENDED')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      -- Migrate databases created with the old 10-digit rule (idempotent).
      ALTER TABLE identity_service.users ALTER COLUMN phone TYPE VARCHAR(20);
      ALTER TABLE identity_service.users DROP CONSTRAINT IF EXISTS users_phone_check;
      ALTER TABLE identity_service.users ADD CONSTRAINT users_phone_check
        CHECK (${phoneCheckSql("phone")});
    `);
    isPostgresConnected = true;
    console.log("[Database] Connected to PostgreSQL (Database per Service).");
  } catch {
    isPostgresConnected = false;
    console.warn(
      "[Database] PostgreSQL on port 5432 is not running -> Using local JSON storage fallback (server/data/*.json).",
    );
  }
}

export async function listUsers(): Promise<StoredUser[]> {
  if (!isPostgresConnected) {
    return readLocalUsers().sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }
  const result = await pool.query<UserRow>(
    `SELECT id, full_name, email, phone, password_hash, role, status, created_at
     FROM identity_service.users
     ORDER BY created_at DESC`,
  );
  return result.rows.map(toStoredUser);
}

export async function findUserByEmail(
  email: string,
): Promise<StoredUser | undefined> {
  const normalized = email.trim().toLowerCase();
  if (!isPostgresConnected) {
    return readLocalUsers().find((u) => u.email.toLowerCase() === normalized);
  }
  const result = await pool.query<UserRow>(
    `SELECT id, full_name, email, phone, password_hash, role, status, created_at
     FROM identity_service.users
     WHERE email = $1`,
    [normalized],
  );
  return result.rows[0] ? toStoredUser(result.rows[0]) : undefined;
}

export async function findUserById(
  id: string,
): Promise<StoredUser | undefined> {
  if (!isPostgresConnected) {
    return readLocalUsers().find((u) => u.id === id);
  }
  const result = await pool.query<UserRow>(
    `SELECT id, full_name, email, phone, password_hash, role, status, created_at
     FROM identity_service.users
     WHERE id = $1`,
    [id],
  );
  return result.rows[0] ? toStoredUser(result.rows[0]) : undefined;
}

export async function createUser(
  fullName: string,
  email: string,
  phone: string,
  password: string,
  role: UserRole = "CUSTOMER",
): Promise<StoredUser> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!isPostgresConnected) {
    const users = readLocalUsers();
    if (
      users.some(
        (u) => u.email === normalizedEmail || u.phone === normalizePhone(phone),
      )
    ) {
      const err = new Error("Duplicate account") as Error & { code?: string };
      err.code = "23505";
      throw err;
    }
    const newUser: StoredUser = {
      id: randomUUID(),
      fullName: fullName.trim(),
      email: normalizedEmail,
      phone: normalizePhone(phone),
      passwordHash: hashPassword(password),
      role,
      status: "ACTIVE",
      createdAt: new Date().toISOString(),
    };
    users.push(newUser);
    writeLocalUsers(users);
    return newUser;
  }

  const result = await pool.query<UserRow>(
    `INSERT INTO identity_service.users
      (id, full_name, email, phone, password_hash, role, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE')
     RETURNING id, full_name, email, phone, password_hash, role, status, created_at`,
    [randomUUID(), fullName, normalizedEmail, phone, hashPassword(password), role],
  );
  return toStoredUser(result.rows[0]);
}

export async function updateUserStatus(
  id: string,
  status: UserStatus,
): Promise<StoredUser | undefined> {
  if (!isPostgresConnected) {
    const users = readLocalUsers();
    const target = users.find((u) => u.id === id);
    if (!target) return undefined;
    target.status = status;
    writeLocalUsers(users);
    return target;
  }

  const result = await pool.query<UserRow>(
    `UPDATE identity_service.users
     SET status = $2, updated_at = now()
     WHERE id = $1
     RETURNING id, full_name, email, phone, password_hash, role, status, created_at`,
    [id, status],
  );
  return result.rows[0] ? toStoredUser(result.rows[0]) : undefined;
}

export async function updateUserProfile(
  id: string,
  fullName: string,
  phone: string,
): Promise<StoredUser | undefined> {
  const trimmedName = fullName.trim();
  const trimmedPhone = normalizePhone(phone);
  if (!isPostgresConnected) {
    const users = readLocalUsers();
    if (users.some((u) => u.id !== id && u.phone === trimmedPhone)) {
      const err = new Error("Phone already registered") as Error & {
        code?: string;
      };
      err.code = "23505";
      throw err;
    }
    const target = users.find((u) => u.id === id);
    if (!target) return undefined;
    target.fullName = trimmedName;
    target.phone = trimmedPhone;
    writeLocalUsers(users);
    return target;
  }

  const result = await pool.query<UserRow>(
    `UPDATE identity_service.users
     SET full_name = $2, phone = $3, updated_at = now()
     WHERE id = $1
     RETURNING id, full_name, email, phone, password_hash, role, status, created_at`,
    [id, trimmedName, trimmedPhone],
  );
  return result.rows[0] ? toStoredUser(result.rows[0]) : undefined;
}

export async function updateUserPassword(
  id: string,
  newPassword: string,
): Promise<boolean> {
  if (!isPostgresConnected) {
    const users = readLocalUsers();
    const target = users.find((u) => u.id === id);
    if (!target) return false;
    target.passwordHash = hashPassword(newPassword);
    writeLocalUsers(users);
    return true;
  }

  const result = await pool.query(
    `UPDATE identity_service.users
     SET password_hash = $2, updated_at = now()
     WHERE id = $1`,
    [id, hashPassword(newPassword)],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function updateUserRole(
  id: string,
  role: UserRole,
): Promise<StoredUser | undefined> {
  if (!isPostgresConnected) {
    const users = readLocalUsers();
    const target = users.find((u) => u.id === id);
    if (!target) return undefined;
    target.role = role;
    writeLocalUsers(users);
    return target;
  }

  const result = await pool.query<UserRow>(
    `UPDATE identity_service.users
     SET role = $2, updated_at = now()
     WHERE id = $1
     RETURNING id, full_name, email, phone, password_hash, role, status, created_at`,
    [id, role],
  );
  return result.rows[0] ? toStoredUser(result.rows[0]) : undefined;
}

export async function seedAdmin(): Promise<void> {
  const email = (process.env.ADMIN_EMAIL ?? "admin@fashionhouse.local")
    .trim()
    .toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "Admin123!";
  const existingAdmin = await findUserByEmail(email);

  if (!isPostgresConnected) {
    const users = readLocalUsers();
    const idx = users.findIndex((u) => u.email === email);
    if (idx >= 0) {
      users[idx].role = "ADMIN";
      users[idx].status = "ACTIVE";
      users[idx].fullName =
        process.env.ADMIN_NAME ?? users[idx].fullName ?? "Fashion House Admin";
      users[idx].passwordHash = hashPassword(password);
      writeLocalUsers(users);
      return;
    }
    await createUser(
      process.env.ADMIN_NAME ?? "Fashion House Admin",
      email,
      process.env.ADMIN_PHONE ?? "0900000000",
      password,
      "ADMIN",
    );
    return;
  }

  if (existingAdmin) {
    await pool.query(
      `UPDATE identity_service.users
       SET role = 'ADMIN', status = 'ACTIVE', password_hash = $2, updated_at = now()
       WHERE id = $1`,
      [existingAdmin.id, hashPassword(password)],
    );
    return;
  }
  await createUser(
    process.env.ADMIN_NAME ?? "Fashion House Admin",
    email,
    process.env.ADMIN_PHONE ?? "0900000000",
    password,
    "ADMIN",
  );
}

export async function seedDefaultCustomer(): Promise<StoredUser> {
  const email = (process.env.CUSTOMER_EMAIL ?? "customer@fashionhouse.local")
    .trim()
    .toLowerCase();
  const password = process.env.CUSTOMER_PASSWORD ?? "Customer123!";
  const phone = process.env.CUSTOMER_PHONE ?? "0999888777";
  const existing = await findUserByEmail(email);

  if (!isPostgresConnected) {
    const users = readLocalUsers();
    const idx = users.findIndex((u) => u.email === email || u.phone === phone);
    if (idx >= 0) {
      users[idx].email = email;
      users[idx].role = "CUSTOMER";
      users[idx].status = "ACTIVE";
      users[idx].fullName =
        process.env.CUSTOMER_NAME ?? users[idx].fullName ?? "Nguyễn Văn An";
      users[idx].passwordHash = hashPassword(password);
      writeLocalUsers(users);
      return users[idx];
    }
    return createUser(
      process.env.CUSTOMER_NAME ?? "Nguyễn Văn An",
      email,
      phone,
      password,
      "CUSTOMER",
    );
  }

  if (existing) {
    await pool.query(
      `UPDATE identity_service.users
       SET role = 'CUSTOMER', status = 'ACTIVE', password_hash = $2, updated_at = now()
       WHERE id = $1`,
      [existing.id, hashPassword(password)],
    );
    return existing;
  }

  const byPhone = await pool.query<UserRow>(
    `SELECT id, full_name, email, phone, password_hash, role, status, created_at
     FROM identity_service.users
     WHERE phone = $1`,
    [phone],
  );
  if (byPhone.rows[0]) {
    await pool.query(
      `UPDATE identity_service.users
       SET email = $2, role = 'CUSTOMER', status = 'ACTIVE', password_hash = $3, updated_at = now()
       WHERE id = $1`,
      [byPhone.rows[0].id, email, hashPassword(password)],
    );
    return toStoredUser({ ...byPhone.rows[0], email });
  }

  return createUser(
    process.env.CUSTOMER_NAME ?? "Nguyễn Văn An",
    email,
    phone,
    password,
    "CUSTOMER",
  );
}

export async function closeDatabase(): Promise<void> {
  if (isPostgresConnected) {
    await pool.end().catch(() => undefined);
  }
}

export async function withDatabaseClient<T>(
  callback: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    return await callback(client);
  } finally {
    client.release();
  }
}
