"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { formatHours } from "@/lib/config";
import { clockIn, clockOut } from "@/lib/time";

export type ClockResult = { ok: boolean; message: string } | null;

/** Clock in / break / out for the staff member who is signed in (they already gave their PIN at sign-in). */
export async function staffClock(_prev: ClockResult, form: FormData): Promise<ClockResult> {
  const user = await requireUser();
  if (user.admin) return { ok: false, message: "Sign in with your own name to clock in." };
  const action = String(form.get("action") ?? "");
  let result: ClockResult;
  if (action === "in") {
    result = (await clockIn(user.id)) === "ok" ? { ok: true, message: "Clocked in." } : { ok: false, message: "Already clocked in." };
  } else if (action === "break" || action === "out") {
    const minutes = await clockOut(user.id, action);
    result =
      minutes === null
        ? { ok: false, message: "You aren't clocked in." }
        : { ok: true, message: `${action === "break" ? "On break" : "Clocked out"}: ${formatHours(minutes)} counted.` };
  } else {
    return { ok: false, message: "Unknown action." };
  }
  revalidatePath("/", "layout");
  return result;
}
