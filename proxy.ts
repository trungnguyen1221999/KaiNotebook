import { NextResponse, type NextRequest } from "next/server";

import { GUEST_COOKIE, SESSION_COOKIE } from "@/lib/auth/constants";

const GUEST_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

/**
 * Sign-in is not required: a visitor without a session is assigned a
 * persistent anonymous guest id on first visit (lib/auth/session.ts turns it
 * into a normal local user), so their notebooks are kept across requests
 * without ever going through sign-in.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE) || request.cookies.has(GUEST_COOKIE)) {
    return NextResponse.next();
  }

  const guestId = crypto.randomUUID();
  // Set on the request too, so this request's own render sees the cookie immediately.
  request.cookies.set(GUEST_COOKIE, guestId);
  const response = NextResponse.next({ request });
  response.cookies.set(GUEST_COOKIE, guestId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: GUEST_MAX_AGE,
  });
  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/notebooks/:path*"],
};
