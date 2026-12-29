import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ADMIN_COOKIE, KIOSK_COOKIE, STAFF_COOKIE, staffId, verifyToken } from "@/lib/session";

// Pages only the admin password opens; staff signed in with their PIN see everything else.
const ADMIN_ONLY = ["/staff", "/timesheets", "/absences"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAdmin = verifyToken(request.cookies.get(ADMIN_COOKIE)?.value, "admin");

  if (pathname === "/login") return NextResponse.next();

  if (pathname === "/kiosk" || pathname.startsWith("/kiosk/")) {
    const isKiosk = verifyToken(request.cookies.get(KIOSK_COOKIE)?.value, "kiosk");
    if (isAdmin || isKiosk) return NextResponse.next();
  } else if (isAdmin) {
    return NextResponse.next();
  } else if (staffId(request.cookies.get(STAFF_COOKIE)?.value) !== null) {
    if (!ADMIN_ONLY.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();
    return NextResponse.redirect(new URL("/board", request.url));
  }

  const url = new URL("/login", request.url);
  url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|clock/|icon.svg).*)"],
};
