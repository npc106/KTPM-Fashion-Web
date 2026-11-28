// Contact-field rules shared by the auth forms and checkout.
// Keep in sync with server/validation.ts.

/** Strip the usual separators people type: spaces, dots, dashes, brackets. */
export function normalizePhone(value: string): string {
  return value.trim().replace(/[\s.\-()]/g, "");
}

/**
 * International phone number: optional leading "+", then 8-15 digits
 * (E.164 allows at most 15 digits).
 */
const PHONE_PATTERN = /^\+?[0-9]{8,15}$/;

export function isValidPhone(value: string): boolean {
  return PHONE_PATTERN.test(normalizePhone(value));
}

/** Basic email shape: something@domain.tld, max 254 characters. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed);
}
