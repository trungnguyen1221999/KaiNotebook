import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth/session";
import { BackendApiError, backendApi } from "@/lib/notebooks/api";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Explains the AI cursor's selection in a sentence or two, for a quick note on the page.
 * The .NET backend validates the selection, counts the AI use against the user's plan, asks the model and
 * cleans the answer; this only forwards the request with the user's login.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to use AI." }, { status: 401 });

  const body = await request.text();
  if (!body) return NextResponse.json({ error: "That selection couldn't be read." }, { status: 400 });

  try {
    const res = await backendApi("/api/ai/explain", { method: "POST", body, signal: request.signal });
    const data = (await res.json()) as { text?: string };
    return NextResponse.json({ text: data.text ?? "" });
  } catch (err) {
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    if (err instanceof BackendApiError) {
      // 402: out of AI uses on the plan, which the client answers by pausing AI and offering an upgrade.
      if (err.status === 402) return NextResponse.json({ error: err.message, limit: "ai" }, { status: 402 });
      // The backend's message is safe to show: "AI is not configured.", "Sign in with Google to use AI." and so on.
      return NextResponse.json({ error: err.message }, { status: [400, 403, 429, 503].includes(err.status) ? err.status : 502 });
    }
    console.error("Explain failed", err);
    return NextResponse.json({ error: "Couldn't reach the AI service." }, { status: 502 });
  }
}
