"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { checkPin } from "@/lib/pin";
import { ADMIN_COOKIE, ADMIN_MAX_AGE, createToken, passwordMatches, STAFF_COOKIE } from "@/lib/session";

const COOKIE = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  maxAge: ADMIN_MAX_AGE,
  path: "/",
};

function safeNext(form: FormData): string {
  const next = String(form.get("next") ?? "/");
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function login(_prev: string | null, form: FormData): Promise<string | null> {
  const store = await cookies();
  if (form.get("mode") === "staff") {
    const employeeId = Number(form.get("employeeId"));
    const result = await checkPin(employeeId, String(form.get("pin") ?? ""));
    if (!result.ok) return result.message;
    store.delete(ADMIN_COOKIE);
    store.set(STAFF_COOKIE, createToken(`staff-${employeeId}`, ADMIN_MAX_AGE), COOKIE);
    redirect(safeNext(form));
  }

  const password = String(form.get("password") ?? "");
  if (!process.env.ADMIN_PASSWORD) return "ADMIN_PASSWORD is not set on the server.";
  // Small delay to slow down guessing.
  await new Promise((r) => setTimeout(r, 400));
  if (!passwordMatches(password)) return "Wrong password.";
  store.delete(STAFF_COOKIE);
  store.set(ADMIN_COOKIE, createToken("admin", ADMIN_MAX_AGE), COOKIE);
  redirect(safeNext(form));
}

export async function logout() {
  const store = await cookies();
  store.delete(ADMIN_COOKIE);
  store.delete(STAFF_COOKIE);
  redirect("/login");
}
