import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { decodeJwtPayload } from "@/lib/auth/jwt";
import { safeRedirect } from "@/lib/auth/constants";
import { setSessionCookie } from "@/lib/auth/session";

const bodySchema = z.object({
  token: z.string().min(1).max(4096),
  next: z.string().optional(),
});

/**
 * Exchanges the JWT our .NET backend issued (passed back via the Google
 * callback redirect, or returned directly from a guest sign-in) for an
 * HTTP-only session cookie. The backend already verified the Google OAuth
 * handshake server-side, so there's no CSRF `state` to re-check here —
 * only that this really looks like one of our tokens.
 */
export async function POST(request: NextRequest) {
  // Same-origin check: only our own pages may call this. It compares the host the browser used with the page's, not `request.nextUrl`,
  // which inside a container (or behind a proxy) holds the server's own address instead.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin && (!host || new URL(origin).host !== host)) {
    return NextResponse.json({ message: "Forbidden." }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ message: "Invalid request." }, { status: 400 });
  }

  const claims = decodeJwtPayload<{ sub?: string }>(parsed.data.token);
  if (!claims?.sub) {
    return NextResponse.json({ message: "Sign-in failed. Please try again." }, { status: 401 });
  }

  await setSessionCookie(parsed.data.token);

  return NextResponse.json({ redirectTo: safeRedirect(parsed.data.next) });
}
