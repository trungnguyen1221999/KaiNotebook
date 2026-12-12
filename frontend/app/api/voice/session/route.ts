import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/session";
import { reserveAiUse } from "@/lib/billing/service";
import { BackendApiError, backendApi } from "@/lib/notebooks/api";

export const runtime = "nodejs";

const bodySchema = z.object({ notebookId: z.uuid() });

/**
 * Starts a voice-note recording. The .NET backend checks the user can edit the
 * notebook, that speech-to-text is configured, and issues a short-lived token
 * that its transcription endpoint requires. One recording session counts as one
 * AI use, however many phrases it transcribes.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to take voice notes." }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  let session: { token: string; expiresAt: string };
  try {
    const res = await backendApi(`/api/notebooks/${parsed.data.notebookId}/voice/session`, { method: "POST" });
    session = await res.json();
  } catch (err) {
    if (err instanceof BackendApiError) {
      if (err.status === 503) return NextResponse.json({ error: "Voice notes are not configured." }, { status: 503 });
      if (err.status === 403 || err.status === 404) return NextResponse.json({ error: "You can't edit this notebook." }, { status: 403 });
      if (err.status === 401) return NextResponse.json({ error: "Sign in to take voice notes." }, { status: 401 });
    }
    console.error("Could not start a voice session on the backend", err);
    return NextResponse.json({ error: "Couldn't start voice notes." }, { status: 502 });
  }

  const usage = await reserveAiUse(user.id);
  if (!usage.ok) return NextResponse.json({ error: usage.error, limit: "ai" }, { status: 402 });

  return NextResponse.json(session);
}
