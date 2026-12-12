import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ADMIN_COOKIE, KIOSK_COOKIE, verifyToken } from "@/lib/session";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAdmin = verifyToken(request.cookies.get(ADMIN_COOKIE)?.value, "admin");

  if (pathname === "/login") return NextResponse.next();

  if (pathname === "/kiosk" || pathname.startsWith("/kiosk/")) {
    const isKiosk = verifyToken(request.cookies.get(KIOSK_COOKIE)?.value, "kiosk");
    if (isAdmin || isKiosk) return NextResponse.next();
  } else if (isAdmin) {
    return NextResponse.next();
  }

  const url = new URL("/login", request.url);
  url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|clock/|icon.svg).*)"],
};
