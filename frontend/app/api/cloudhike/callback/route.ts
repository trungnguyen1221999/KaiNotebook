import { timingSafeEqual } from "node:crypto";
import { after, NextResponse, type NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth/session";
import { STATE_COOKIE, appOrigin } from "@/lib/backend/config";
import { ensureMoveStarted } from "@/lib/backend/move";
import { completeConnect, setupBackend } from "@/lib/backend/service";

export const runtime = "nodejs";
// Room to wait for the database and storage, then move the notebooks, after the redirect.
export const maxDuration = 300;

const sameState = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * CloudHike sends the user back here after Allow (or Cancel). We check the state,
 * exchange the code server-side, then start provisioning right away so setup is one click.
 */
export async function GET(request: NextRequest) {
  const back = (result: string) => {
    const res = NextResponse.redirect(`${appOrigin()}/dashboard?cloudhike=${result}`);
    res.cookies.delete({ name: STATE_COOKIE, path: "/api/cloudhike" });
    return res;
  };

  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(`${appOrigin()}/sign-in?next=/dashboard`);

  const params = request.nextUrl.searchParams;
  const state = params.get("state") ?? "";
  const expected = request.cookies.get(STATE_COOKIE)?.value ?? "";
  if (!state || !expected || !sameState(state, expected)) return back("error");
  if (params.get("error")) return back("cancelled");

  const code = params.get("code");
  if (!code) return back("error");

  const connected = await completeConnect(user.id, code);
  if (!connected.ok) return back("error");

  // Failures here are shown in the dialog, which offers to retry.
  const setup = await setupBackend(user.id);
  // Move their notebooks as soon as the backend can hold them, whether or not the dialog is open.
  if (setup.ok) after(() => ensureMoveStarted(user.id));
  return back("connected");
}
