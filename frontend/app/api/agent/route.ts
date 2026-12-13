import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth/session";
import { BackendApiError, backendApi } from "@/lib/notebooks/api";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Statuses the backend uses for problems the user can read about; anything else is shown as a bad gateway. */
const PASS_THROUGH = new Set([400, 403, 404, 429, 501, 503]);

/**
 * The notebook agent's chat. The .NET backend reads the page from the notebook, asks the model and streams the
 * reply as newline-delimited JSON events, counting the AI use against the user's plan; this only forwards the
 * request with the user's login and passes the stream on untouched.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to use the agent." }, { status: 401 });

  const body = await request.text();
  if (!body) return NextResponse.json({ error: "That message couldn't be read." }, { status: 400 });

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
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    if (err instanceof BackendApiError) {
      // 402: out of AI uses on the plan, which the client answers by pausing AI and offering an upgrade.
      if (err.status === 402) return NextResponse.json({ error: err.message, limit: "ai" }, { status: 402 });
      return NextResponse.json({ error: err.message }, { status: PASS_THROUGH.has(err.status) ? err.status : 502 });
    }
    console.error("Agent chat failed", err);
    return NextResponse.json({ error: "Couldn't reach the AI service." }, { status: 502 });
  }
}
