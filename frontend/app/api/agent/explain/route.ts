import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth/session";
import { reserveAiUse } from "@/lib/billing/service";
import { BackendApiError, backendApi } from "@/lib/notebooks/api";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Explains the AI cursor's selection in a sentence or two, for a quick note on the page.
 * The .NET backend validates the selection, asks the model and cleans the answer; this
 * only forwards the request with the user's login and counts the AI use.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to use AI." }, { status: 401 });

  const body = await request.text();
  if (!body) return NextResponse.json({ error: "That selection couldn't be read." }, { status: 400 });

  const usage = await reserveAiUse(user.id);
  if (!usage.ok) return NextResponse.json({ error: usage.error, limit: "ai" }, { status: 402 });

  try {
    const res = await backendApi("/api/ai/explain", { method: "POST", body, signal: request.signal });
    const data = (await res.json()) as { text?: string };
    return NextResponse.json({ text: data.text ?? "" });
  } catch (err) {
    await usage.release();
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    if (err instanceof BackendApiError) {
      // The backend's message is safe to show: "AI is not configured.", "Too many requests…" and so on.
      return NextResponse.json({ error: err.message }, { status: err.status === 429 || err.status === 503 || err.status === 400 ? err.status : 502 });
    }
    console.error("Explain failed", err);
    return NextResponse.json({ error: "Couldn't reach the AI service." }, { status: 502 });
  }
}
