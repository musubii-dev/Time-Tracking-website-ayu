"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isDateKey, TIMEZONE } from "@/lib/config";
import { KIOSK_COOKIE, KIOSK_MAX_AGE, createToken } from "@/lib/session";
import { clearOrdersCache } from "@/lib/sheets";
import {
  ABSENCE_KINDS,
  addEmployee,
  deleteAbsence,
  deleteEntry,
  recordAbsence,
  setEmployeeActive,
  setEmployeePin,
  updateEntry,
} from "@/lib/time";

export type FormResult = { ok: boolean; message: string } | null;

function validPin(pin: string) {
  return /^\d{4,8}$/.test(pin);
}

export async function addStaff(_prev: FormResult, form: FormData): Promise<FormResult> {
  await requireAdmin();
  const name = String(form.get("name") ?? "").trim().slice(0, 80);
  const pin = String(form.get("pin") ?? "");
  if (!name) return { ok: false, message: "Enter a name." };
  if (!validPin(pin)) return { ok: false, message: "PIN must be 4–8 digits." };
  await addEmployee(name, await bcrypt.hash(pin, 10));
  revalidatePath("/staff");
  return { ok: true, message: `${name} added.` };
}

export async function resetPin(_prev: FormResult, form: FormData): Promise<FormResult> {
  await requireAdmin();
  const id = Number(form.get("id"));
  const pin = String(form.get("pin") ?? "");
  if (!validPin(pin)) return { ok: false, message: "PIN must be 4–8 digits." };
  await setEmployeePin(id, await bcrypt.hash(pin, 10));
  return { ok: true, message: "PIN updated." };
}

export async function toggleStaff(form: FormData) {
  await requireAdmin();
  await setEmployeeActive(Number(form.get("id")), form.get("active") === "true");
  revalidatePath("/staff");
}

export async function addAbsence(_prev: FormResult, form: FormData): Promise<FormResult> {
  await requireAdmin();
  const employeeId = Number(form.get("employeeId"));
  const date = String(form.get("date") ?? "");
  const kind = String(form.get("kind") ?? "");
  const note = String(form.get("note") ?? "").trim().slice(0, 300) || null;
  if (!employeeId) return { ok: false, message: "Choose a person." };
  if (!isDateKey(date)) return { ok: false, message: "Choose a date." };
  if (!(ABSENCE_KINDS as readonly string[]).includes(kind)) return { ok: false, message: "Choose a reason." };
  await recordAbsence(employeeId, date, kind, note);
  revalidatePath("/absences");
  return { ok: true, message: "Absence saved." };
}

export async function removeAbsence(form: FormData) {
  await requireAdmin();
  await deleteAbsence(Number(form.get("id")));
  revalidatePath("/absences");
}

/** Parses a datetime-local value ("YYYY-MM-DDTHH:mm") as wall time in the app time zone. */
function parseLocal(value: string): Date | null {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return null;
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // Find the zone's offset at that moment and correct for it.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(asUtc));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return new Date(asUtc - (shown - asUtc));
}

export async function editEntry(_prev: FormResult, form: FormData): Promise<FormResult> {
  await requireAdmin();
  const id = Number(form.get("id"));
  const clockIn = parseLocal(String(form.get("clockIn") ?? ""));
  const outRaw = String(form.get("clockOut") ?? "");
  const clockOut = outRaw ? parseLocal(outRaw) : null;
  if (!clockIn || (outRaw && !clockOut)) return { ok: false, message: "Invalid time." };
  if (clockOut && clockOut < clockIn) return { ok: false, message: "Clock-out is before clock-in." };
  await updateEntry(id, clockIn, clockOut);
  revalidatePath("/timesheets");
  return { ok: true, message: "Saved." };
}

export async function removeEntry(form: FormData) {
  await requireAdmin();
  await deleteEntry(Number(form.get("id")));
  revalidatePath("/timesheets");
}

export async function refreshOrders() {
  await requireAdmin();
  clearOrdersCache();
  revalidatePath("/", "layout");
}

/** Remembers this browser as the shared time-clock device, then opens the kiosk. */
export async function enrollKiosk() {
  await requireAdmin();
  const store = await cookies();
  store.set(KIOSK_COOKIE, createToken("kiosk", KIOSK_MAX_AGE), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: KIOSK_MAX_AGE,
    path: "/",
  });
  redirect("/kiosk");
}
