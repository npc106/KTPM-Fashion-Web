// Shared contact-field rules for the server.
// Keep in sync with src/features/auth/auth.validation.ts (client).

/** Strip the usual separators people type: spaces, dots, dashes, brackets. */
export function normalizePhone(value: string): string {
  return value.trim().replace(/[\s.\-()]/g, "");
}

/**
 * International phone number: optional leading "+", then 8-15 digits
 * (E.164 allows at most 15 digits). Vietnamese mobile numbers such as
 * 0912345678 pass; numbers from other countries are not forced to 10 digits.
 */
export const PHONE_PATTERN = /^\+?[0-9]{8,15}$/;

export function isValidPhone(value: string): boolean {
  return PHONE_PATTERN.test(normalizePhone(value));
}

/** Basic email shape: something@domain.tld, max 254 characters. */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed);
}

/** SQL CHECK expression matching PHONE_PATTERN, for the given column. */
export function phoneCheckSql(column: string): string {
  return `${column} ~ '^\\+?[0-9]{8,15}$'`;
}
