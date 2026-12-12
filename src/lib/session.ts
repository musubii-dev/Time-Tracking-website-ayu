// Signed cookie helpers. Used by proxy.ts and server code, so no "server-only".
import { createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "pd_admin";
export const KIOSK_COOKIE = "pd_kiosk";
export const ADMIN_MAX_AGE = 60 * 60 * 24 * 7; // 7 days
export const KIOSK_MAX_AGE = 60 * 60 * 24 * 400; // browsers cap at 400 days

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET must be set (16+ characters)");
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

/** Creates "<role>.<expiry>.<signature>". */
export function createToken(role: "admin" | "kiosk", maxAgeSeconds: number): string {
  const payload = `${role}.${Math.floor(Date.now() / 1000) + maxAgeSeconds}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token: string | undefined, role: "admin" | "kiosk"): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== role) return false;
  const payload = `${parts[0]}.${parts[1]}`;
  let expected: string;
  try {
    expected = sign(payload);
  } catch {
    return false;
  }
  const a = Buffer.from(parts[2]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  return Number(parts[1]) > Date.now() / 1000;
}

export function passwordMatches(input: string): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  const a = createHmac("sha256", "pw").update(input).digest();
  const b = createHmac("sha256", "pw").update(expected).digest();
  return timingSafeEqual(a, b);
}
