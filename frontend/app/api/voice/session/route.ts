import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/session";
import { reserveAiUse } from "@/lib/billing/service";
import { canEdit, notebookAccess } from "@/lib/notebooks/access";
import { fishApiKey, signVoiceToken } from "@/lib/voice/token";

export const runtime = "nodejs";

const bodySchema = z.object({ notebookId: z.uuid() });

/**
 * Starts a voice-note recording. One recording session counts as one AI use,
 * however many phrases it transcribes. Returns a short-lived token that the
 * transcribe endpoint accepts for this notebook.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to take voice notes." }, { status: 401 });

  if (!fishApiKey()) return NextResponse.json({ error: "Voice notes are not configured. Set FISH_AUDIO_API_KEY." }, { status: 503 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  const access = await notebookAccess(user, parsed.data.notebookId, "write");
  if (!access || !canEdit(access.role)) return NextResponse.json({ error: "You can't edit this notebook." }, { status: 403 });

  const usage = await reserveAiUse(user.id);
  if (!usage.ok) return NextResponse.json({ error: usage.error, limit: "ai" }, { status: 402 });

  return NextResponse.json(signVoiceToken({ userId: user.id, notebookId: parsed.data.notebookId }));
}
