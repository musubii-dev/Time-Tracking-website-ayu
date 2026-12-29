import "server-only";
import bcrypt from "bcryptjs";
import { getPinHash } from "./time";

// Lock an employee for 5 minutes after 5 wrong PINs (per server instance).
const failures = new Map<number, { count: number; until: number }>();
const MAX_TRIES = 5;
const LOCK_MS = 5 * 60_000;

/** Checks a staff PIN, with a lockout after repeated wrong tries. */
export async function checkPin(employeeId: number, pin: string): Promise<{ ok: true; name: string } | { ok: false; message: string }> {
  if (!Number.isInteger(employeeId) || employeeId <= 0) return { ok: false, message: "Choose your name first." };
  if (!/^\d{4,8}$/.test(pin)) return { ok: false, message: "Enter your 4–8 digit PIN." };

  const lock = failures.get(employeeId);
  if (lock && lock.until > Date.now()) {
    const mins = Math.ceil((lock.until - Date.now()) / 60_000);
    return { ok: false, message: `Too many wrong PINs. Try again in ${mins} min.` };
  }

  const emp = await getPinHash(employeeId);
  if (!emp || !(await bcrypt.compare(pin, emp.pinHash))) {
    const count = (lock?.count ?? 0) + 1;
    failures.set(employeeId, count >= MAX_TRIES ? { count: 0, until: Date.now() + LOCK_MS } : { count, until: 0 });
    return { ok: false, message: "That PIN doesn't match. Please try again." };
  }
  failures.delete(employeeId);
  return { ok: true, name: emp.name };
}
