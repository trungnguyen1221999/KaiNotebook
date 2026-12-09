import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { fetchSession } from "@/lib/auth/cloudhike";
import { OAUTH_STATE_COOKIE, safeRedirect } from "@/lib/auth/constants";
import { setSessionCookie, syncUser } from "@/lib/auth/session";

const bodySchema = z.object({
  token: z.string().min(1).max(4096),
  state: z.string().min(1).max(128),
  next: z.string().optional(),
});

/** Exchanges a social sign-in token (from the callback fragment) for an HTTP-only session cookie. */
export async function POST(request: NextRequest) {
  // Same-origin check: only our own callback page may call this.
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({ message: "Forbidden." }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ message: "Invalid request." }, { status: 400 });
  }

  const expectedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;
  if (!expectedState || expectedState !== parsed.data.state) {
    return NextResponse.json(
      { message: "Your sign-in link expired. Please try again." },
      { status: 400 },
    );
  }

  let session;
  try {
    session = await fetchSession(parsed.data.token);
  } catch {
    return NextResponse.json(
      { message: "Sign-in is temporarily unavailable. Please try again." },
      { status: 503 },
    );
  }
  if (!session) {
    return NextResponse.json({ message: "Sign-in failed. Please try again." }, { status: 401 });
  }

  await syncUser(session.user, "google");
  await setSessionCookie(parsed.data.token, session.session?.expiresAt);

  const res = NextResponse.json({ redirectTo: safeRedirect(parsed.data.next) });
  res.cookies.delete(OAUTH_STATE_COOKIE);
  return res;
}
