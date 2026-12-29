"use server";

import { revalidatePath } from "next/cache";
import { announceAbsence } from "@/lib/alerts";
import { requireKioskOrAdmin } from "@/lib/auth";
import { checkPin } from "@/lib/pin";
import { dateKey, formatHours } from "@/lib/config";
import { ABSENCE_KINDS, clockIn, clockOut, recordAbsence } from "@/lib/time";

export type KioskResult = { ok: boolean; message: string } | null;

export async function kioskAction(_prev: KioskResult, form: FormData): Promise<KioskResult> {
  await requireKioskOrAdmin();

  const employeeId = Number(form.get("employeeId"));
  const action = String(form.get("action") ?? "");
  const emp = await checkPin(employeeId, String(form.get("pin") ?? ""));
  if (!emp.ok) return emp;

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
