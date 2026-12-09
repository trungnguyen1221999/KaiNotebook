import { NextResponse, type NextRequest } from "next/server";

import { authBaseUrl } from "@/lib/auth/cloudhike";
import { OAUTH_STATE_COOKIE, safeRedirect } from "@/lib/auth/constants";

/**
 * Starts Google sign-in. CloudHike sends the browser back to /auth/callback
 * with the session token in the URL fragment. The random `state` is bound to an
 * HTTP-only cookie so the callback can reject tokens it did not ask for (login CSRF).
 */
export async function GET(request: NextRequest) {
  const next = safeRedirect(request.nextUrl.searchParams.get("next"));
  const state = crypto.randomUUID();

  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") || request.nextUrl.origin;
  const returnTo = new URL("/auth/callback", origin);
  returnTo.searchParams.set("state", state);
  returnTo.searchParams.set("next", next);

  const target = `${authBaseUrl()}/social/google?to=${encodeURIComponent(returnTo.toString())}`;
  const res = NextResponse.redirect(target);
  res.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 10,
  });
  return res;
}
