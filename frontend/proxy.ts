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

  // A signed-out visitor opening a notebook link (e.g. from an invite email) gets a sign-in screen that says what was shared.
  const shared = /^\/notebooks\/([0-9a-f-]{36})\/?$/i.exec(request.nextUrl.pathname);
  if (shared) {
    return NextResponse.redirect(new URL(`/shared/${shared[1]}`, request.url));
  }

  const signInUrl = new URL("/sign-in", request.url);
  signInUrl.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(signInUrl);
}

export const config = {
  matcher: ["/dashboard/:path*", "/notebooks/:path*"],
};
