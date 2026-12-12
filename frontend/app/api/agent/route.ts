import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth/session";
import { reserveAiUse } from "@/lib/billing/service";
import { BackendApiError, backendApi } from "@/lib/notebooks/api";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Statuses the backend uses for problems the user can read about; anything else is shown as a bad gateway. */
const PASS_THROUGH = new Set([400, 403, 404, 429, 501, 503]);

/**
 * The notebook agent's chat. The .NET backend reads the page from the notebook, asks the model and streams the
 * reply as newline-delimited JSON events; this only forwards the request with the user's login, counts the AI
 * use and passes the stream on untouched.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to use the agent." }, { status: 401 });

  const body = await request.text();
  if (!body) return NextResponse.json({ error: "That message couldn't be read." }, { status: 400 });

  const usage = await reserveAiUse(user.id);
  if (!usage.ok) return NextResponse.json({ error: usage.error, limit: "ai" }, { status: 402 });

  try {
    const res = await backendApi("/api/ai/chat", { method: "POST", body, signal: request.signal });
    return new Response(res.body, {
      headers: {
        "content-type": "application/x-ndjson; charset=utf-8",
        "cache-control": "no-store",
        "x-accel-buffering": "no",
      },
    });
  } catch (err) {
    await usage.release();
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    if (err instanceof BackendApiError) {
      return NextResponse.json({ error: err.message }, { status: PASS_THROUGH.has(err.status) ? err.status : 502 });
    }
    console.error("Agent chat failed", err);
    return NextResponse.json({ error: "Couldn't reach the AI service." }, { status: 502 });
  }
}
