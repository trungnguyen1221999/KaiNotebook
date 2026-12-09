import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth/session";
import { STATE_COOKIE, appOrigin, connectEnabled } from "@/lib/backend/config";
import { authorizeUrl } from "@/lib/backend/service";

export const runtime = "nodejs";

/** Starts "Connect to CloudHike": remembers a random state and sends the user to CloudHike to click Allow. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(`${appOrigin()}/sign-in?next=/dashboard`);
  if (!connectEnabled()) return NextResponse.redirect(`${appOrigin()}/dashboard?cloudhike=not-configured`);

  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authorizeUrl(state));
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/cloudhike",
    maxAge: 10 * 60,
  });
  return res;
}
