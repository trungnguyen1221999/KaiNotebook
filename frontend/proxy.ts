import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE } from "@/lib/auth/constants";

/**
 * Notebooks/dashboard require a session now (Google or guest) — guests are no
 * longer auto-provisioned here; "Continue as guest" on the sign-in page
 * explicitly starts one (lib/auth/session.ts reads the resulting JWT cookie).
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.next();
  }

  const signInUrl = new URL("/sign-in", request.url);
  signInUrl.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(signInUrl);
}

export const config = {
  matcher: ["/dashboard/:path*", "/notebooks/:path*"],
};
