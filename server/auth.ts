import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export type UserRole = "CUSTOMER" | "ADMIN";
export type UserStatus = "ACTIVE" | "SUSPENDED";

export interface StoredUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
}

const TOKEN_TTL_SECONDS = 60 * 60 * 8;

export function toPublicUser(user: StoredUser): PublicUser {
  const { id, fullName, email, phone, role, status } = user;
  return { id, fullName, email, phone, role, status };
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, encoded: string): boolean {
  const [salt, expectedHex] = encoded.split(":");
  if (!salt || !expectedHex) return false;
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

function tokenSecret(): string {
  return process.env.AUTH_SECRET ?? "development-only-change-me";
}

export function createToken(user: PublicUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      role: user.role,
      exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", tokenSecret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function readToken(token: string): { sub: string; role: UserRole } | undefined {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return undefined;
  const expected = createHmac("sha256", tokenSecret()).update(payload).digest("base64url");
  if (signature.length !== expected.length ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return undefined;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub?: string;
      role?: UserRole;
      exp?: number;
    };
    if (!parsed.sub || (parsed.role !== "CUSTOMER" && parsed.role !== "ADMIN") ||
        !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return undefined;
    return { sub: parsed.sub, role: parsed.role };
  } catch {
    return undefined;
  }
}
