import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, KIOSK_COOKIE, verifyToken } from "./session";

export async function isAdmin(): Promise<boolean> {
  const store = await cookies();
  return verifyToken(store.get(ADMIN_COOKIE)?.value, "admin");
}

/** Server actions call this: proxy.ts guards pages, but actions are checked again here. */
export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect("/login");
}

export async function requireKioskOrAdmin(): Promise<void> {
  const store = await cookies();
  if (
    verifyToken(store.get(ADMIN_COOKIE)?.value, "admin") ||
    verifyToken(store.get(KIOSK_COOKIE)?.value, "kiosk")
  ) {
    return;
  }
  redirect("/login");
}
