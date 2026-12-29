import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { ADMIN_COOKIE, KIOSK_COOKIE, STAFF_COOKIE, staffId, verifyToken } from "./session";

/** Who is signed in: the shared admin login, or a staff member with their own name and PIN. */
export type User = { admin: true; name: "Admin"; key: "admin" } | { admin: false; name: string; key: string; id: number };

export async function currentUser(): Promise<User | null> {
  const store = await cookies();
  if (verifyToken(store.get(ADMIN_COOKIE)?.value, "admin")) return { admin: true, name: "Admin", key: "admin" };
  const id = staffId(store.get(STAFF_COOKIE)?.value);
  if (id === null) return null;
  // A deactivated person loses access at once, even with a valid cookie.
  const sql = await db();
  const [row] = await sql<{ name: string }>`SELECT name FROM employees WHERE id = ${id} AND active`;
  return row ? { admin: false, name: row.name, key: `staff:${id}`, id } : null;
}

export async function isAdmin(): Promise<boolean> {
  return (await currentUser())?.admin === true;
}

/** Server actions call these: proxy.ts guards pages, but actions are checked again here. */
export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect("/login");
}

export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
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
