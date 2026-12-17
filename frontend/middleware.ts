import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC = ["/api/session", "/api/health", "/healthz"];
const REDIRECT_TRACER = process.env.NEXT_PUBLIC_AUTH_REDIRECT_TRACER === "1";
function trace(reason: string, from: string, to: string) {
  if (REDIRECT_TRACER) console.info("[auth-redirect]", reason, from, "->", to);
}
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/signup/setup") || pathname.startsWith("/_next") || pathname.includes(".")) {
    return NextResponse.next();
  }
  const token = req.cookies.get("__Host-sq_access")?.value
    || req.cookies.get("__Secure-sq_access")?.value
    || req.cookies.get("sq_session")?.value;
  // A long-lived refresh cookie keeps the session alive after the short access
  // cookie expires. Only redirect when neither cookie is present.
  const refreshToken = req.cookies.get("__Host-sq_refresh")?.value
    || req.cookies.get("__Secure-sq_refresh")?.value;
  // /signup redirects to the single auth screen (/login), preserving query.
  if (pathname === "/signup") {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    trace("signup-redirects-to-login", pathname, "/login");
    return NextResponse.redirect(url);
  }
  const isAuthRoute = pathname === "/login";
  if (token && isAuthRoute) {
    const url = req.nextUrl.clone();
    url.pathname = "/home";
    url.search = "";
    trace("authed-user-away-from-login", pathname, "/home");
    return NextResponse.redirect(url);
  }
  if (isAuthRoute || PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next();
  }
  if (!token && !refreshToken) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", `${pathname}${req.nextUrl.search}`);
    trace("no-session-redirect-to-login", pathname, "/login");
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|pwa-version.js|pwa-precache.json|install-prompt.js|offline.html|icons/).*)",
  ],
};
