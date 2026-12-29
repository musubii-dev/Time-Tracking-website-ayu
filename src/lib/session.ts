// Signed cookie helpers. Used by proxy.ts and server code, so no "server-only".
import { createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "pd_admin";
export const KIOSK_COOKIE = "pd_kiosk";
export const STAFF_COOKIE = "pd_staff";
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

/** Creates "<role>.<expiry>.<signature>"; a staff member's role is "staff-<employee id>". */
export function createToken(role: "admin" | "kiosk" | `staff-${number}`, maxAgeSeconds: number): string {
  const payload = `${role}.${Math.floor(Date.now() / 1000) + maxAgeSeconds}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token: string | undefined, role: "admin" | "kiosk"): boolean {
  return tokenRole(token) === role;
}

/** The employee id in a valid staff token, else null. */
export function staffId(token: string | undefined): number | null {
  const m = tokenRole(token)?.match(/^staff-(\d+)$/);
  return m ? Number(m[1]) : null;
}

/** The role of a valid, unexpired token, else null. */
function tokenRole(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const payload = `${parts[0]}.${parts[1]}`;
  let expected: string;
  try {
    expected = sign(payload);
  } catch {
    return null;
  }
  const a = Buffer.from(parts[2]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return Number(parts[1]) > Date.now() / 1000 ? parts[0] : null;
}

export function passwordMatches(input: string): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  const a = createHmac("sha256", "pw").update(input).digest();
  const b = createHmac("sha256", "pw").update(expected).digest();
  return timingSafeEqual(a, b);
}
