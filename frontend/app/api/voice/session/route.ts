import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/session";
import { BackendApiError, backendApi } from "@/lib/notebooks/api";

export const runtime = "nodejs";

const bodySchema = z.object({ notebookId: z.uuid() });

/**
 * Starts a voice-note recording. The .NET backend checks the user can edit the notebook, that speech-to-text is
 * configured and that they have an AI use left (one recording session counts as one, however many phrases it
 * transcribes), and issues a short-lived token that its transcription endpoint requires.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to take voice notes." }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  try {
    const res = await backendApi(`/api/notebooks/${parsed.data.notebookId}/voice/session`, { method: "POST" });
    return NextResponse.json(await res.json());
  } catch (err) {
    if (err instanceof BackendApiError) {
      if (err.status === 402) return NextResponse.json({ error: err.message, limit: "ai" }, { status: 402 });
      if (err.status === 429) return NextResponse.json({ error: err.message }, { status: 429 });
      if (err.status === 503) return NextResponse.json({ error: "Voice notes are not configured." }, { status: 503 });
      // "Sign in with Google to use AI." for a guest, or no permission to edit this notebook.
      if (err.status === 403) return NextResponse.json({ error: err.message }, { status: 403 });
      if (err.status === 404) return NextResponse.json({ error: "You can't edit this notebook." }, { status: 403 });
      if (err.status === 401) return NextResponse.json({ error: "Sign in to take voice notes." }, { status: 401 });
    }
    console.error("Could not start a voice session on the backend", err);
    return NextResponse.json({ error: "Couldn't start voice notes." }, { status: 502 });
  }
}
