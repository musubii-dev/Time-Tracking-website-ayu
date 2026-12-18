"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { announceAbsence } from "@/lib/alerts";
import { requireKioskOrAdmin } from "@/lib/auth";
import { dateKey, formatHours } from "@/lib/config";
import { ABSENCE_KINDS, clockIn, clockOut, getPinHash, recordAbsence } from "@/lib/time";

export type KioskResult = { ok: boolean; message: string } | null;

// Lock an employee for 5 minutes after 5 wrong PINs (per server instance).
const failures = new Map<number, { count: number; until: number }>();
const MAX_TRIES = 5;
const LOCK_MS = 5 * 60_000;

export async function kioskAction(_prev: KioskResult, form: FormData): Promise<KioskResult> {
  await requireKioskOrAdmin();

  const employeeId = Number(form.get("employeeId"));
  const pin = String(form.get("pin") ?? "");
  const action = String(form.get("action") ?? "");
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
    failures.set(
      employeeId,
      count >= MAX_TRIES ? { count: 0, until: Date.now() + LOCK_MS } : { count, until: 0 },
    );
    return { ok: false, message: "That PIN doesn't match. Please try again." };
  }
  failures.delete(employeeId);

  const first = emp.name.split(" ")[0];
  let result: KioskResult;
  if (action === "in") {
    const r = await clockIn(employeeId);
    result =
      r === "ok"
        ? { ok: true, message: `Good to see you, ${first}! You're clocked in.` }
        : { ok: false, message: `${first}, you're already clocked in.` };
  } else if (action === "break" || action === "out") {
    const minutes = await clockOut(employeeId, action);
    result =
      minutes === null
        ? { ok: false, message: `${first}, you aren't clocked in right now.` }
        : action === "break"
          ? { ok: true, message: `Enjoy your break, ${first}! ${formatHours(minutes)} counted. Tap Clock in when you're back.` }
          : { ok: true, message: `See you, ${first}! You worked ${formatHours(minutes)}.` };
  } else if (action === "absent") {
    const kind = String(form.get("kind") ?? "");
    if (!(ABSENCE_KINDS as readonly string[]).includes(kind)) return { ok: false, message: "Choose a reason." };
    const note = String(form.get("note") ?? "").trim().slice(0, 300) || null;
    await recordAbsence(employeeId, dateKey(), kind, note);
    await announceAbsence(emp.name, kind, note);
    result = { ok: true, message: `Thanks, ${first}. Today is marked as ${kind.toLowerCase()} leave.` };
  } else {
    return { ok: false, message: "Unknown action." };
  }

  revalidatePath("/kiosk");
  return result;
}
