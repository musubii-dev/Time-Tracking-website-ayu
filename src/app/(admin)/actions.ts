"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireUser } from "@/lib/auth";
import { isDateKey, parseLocal } from "@/lib/config";
import { KIOSK_COOKIE, KIOSK_MAX_AGE, createToken } from "@/lib/session";
import { clearOrdersCache } from "@/lib/sheets";
import {
  ABSENCE_KINDS,
  addAvailability,
  addEmployee,
  clockIn,
  clockOut,
  deleteAbsence,
  deleteAvailability,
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

/** Admin logs In / Break / Out for someone at a chosen time. */
export async function logTime(_prev: FormResult, form: FormData): Promise<FormResult> {
  await requireAdmin();
  const employeeId = Number(form.get("employeeId"));
  const kind = String(form.get("kind") ?? "");
  const at = parseLocal(String(form.get("at") ?? ""));
  if (!employeeId) return { ok: false, message: "Choose a person." };
  if (!at) return { ok: false, message: "Choose a time." };
  if (at.getTime() > Date.now() + 60_000) return { ok: false, message: "That time is in the future." };
  if (kind === "in") {
    if ((await clockIn(employeeId, at)) === "already-in") return { ok: false, message: "Already clocked in." };
  } else if (kind === "break" || kind === "out") {
    const minutes = await clockOut(employeeId, kind, at);
    if (minutes === null) return { ok: false, message: "Not clocked in at that time." };
  } else {
    return { ok: false, message: "Choose In, Break or Out." };
  }
  revalidatePath("/absences");
  revalidatePath("/timesheets");
  return { ok: true, message: "Time saved." };
}

export async function addAvail(_prev: FormResult, form: FormData): Promise<FormResult> {
  await requireAdmin();
  const employeeId = Number(form.get("employeeId"));
  const available = form.get("available") === "yes";
  const start = parseLocal(String(form.get("start") ?? ""));
  const end = parseLocal(String(form.get("end") ?? ""));
  const note = String(form.get("note") ?? "").trim().slice(0, 300) || null;
  if (!employeeId) return { ok: false, message: "Choose a person." };
  if (!start || !end) return { ok: false, message: "Choose the from and to times." };
  if (end <= start) return { ok: false, message: "'To' must be after 'From'." };
  await addAvailability(employeeId, available, start, end, note);
  revalidatePath("/absences");
  return { ok: true, message: "Saved." };
}

export async function removeAvail(form: FormData) {
  await requireAdmin();
  await deleteAvailability(Number(form.get("id")));
  revalidatePath("/absences");
}

/** Parses a datetime-local value ("YYYY-MM-DDTHH:mm") as wall time in the app time zone. */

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
  await requireUser();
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
