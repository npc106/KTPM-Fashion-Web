import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Uploaded product photos live here; the folder is gitignored. */
export const UPLOAD_DIR = path.resolve(process.cwd(), "server", "uploads");
export const UPLOAD_URL_PREFIX = "/uploads/";
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const ACCEPTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

/**
 * Identify the real image format from its leading bytes, so a renamed or
 * mislabelled file is rejected. Returns the file extension, or undefined.
 */
export function detectImageExtension(buffer: Buffer): "jpg" | "png" | "webp" | undefined {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpg";
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "png";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return undefined;
}

/** Writes the image to disk and returns the URL the client should use. */
export function saveProductImage(buffer: Buffer, extension: string): string {
  mkdirSync(UPLOAD_DIR, { recursive: true });
  const fileName = `${randomUUID()}.${extension}`;
  writeFileSync(path.join(UPLOAD_DIR, fileName), buffer);
  return `${UPLOAD_URL_PREFIX}${fileName}`;
}
