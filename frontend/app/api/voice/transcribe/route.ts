import { NextResponse, type NextRequest } from "next/server";

import { BackendApiError, backendApi } from "@/lib/notebooks/api";

export const runtime = "nodejs";
export const maxDuration = 60;

/** The client sends 16 kHz mono 16-bit WAV phrases of at most ~20 s (≈640 KB); the backend enforces the same limit. */
const MAX_BYTES = 2 * 1024 * 1024;
const LANGUAGE = /^[a-z]{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The backend's message for a lapsed recording session (see VoiceNoteErrors.SessionExpired). */
const SESSION_EXPIRED = "The recording session expired.";

/**
 * Transcribes one spoken phrase through the .NET backend, which calls Fish Audio.
 *
 * The browser only sends audio its voice activity detector judged to be
 * speech, so silence is never uploaded or billed. The body is the raw WAV;
 * `x-voice-token` comes from /api/voice/session and the notebook is named by
 * `?notebook=`. `?lang=en` is an optional ISO 639-1 hint (Fish Audio auto-detects without it).
 */
export async function POST(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const notebookId = params.get("notebook") ?? "";
  const token = request.headers.get("x-voice-token");
  if (!UUID.test(notebookId) || !token) return NextResponse.json({ error: "Start a recording first." }, { status: 401 });

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) return NextResponse.json({ error: "Audio is too long." }, { status: 413 });
  const audio = await request.arrayBuffer().catch(() => null);
  if (!audio || audio.byteLength < 64) return NextResponse.json({ error: "No audio." }, { status: 400 });
  if (audio.byteLength > MAX_BYTES) return NextResponse.json({ error: "Audio is too long." }, { status: 413 });

  const lang = params.get("lang");
  const query = lang && LANGUAGE.test(lang) ? `?lang=${lang}` : "";

  try {
    const res = await backendApi(`/api/notebooks/${notebookId}/voice/transcribe${query}`, {
      method: "POST",
      headers: { "content-type": "audio/wav", "x-voice-token": token },
      body: audio,
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(50_000)]),
    });
    const data = (await res.json().catch(() => null)) as { text?: unknown } | null;
    return NextResponse.json({ text: typeof data?.text === "string" ? data.text : "" });
  } catch (err) {
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    if (err instanceof BackendApiError) {
      if (err.status === 401 && err.message === SESSION_EXPIRED)
        return NextResponse.json({ error: err.message, code: "session_expired" }, { status: 401 });
      if (err.status === 401) return NextResponse.json({ error: "Start a recording first." }, { status: 401 });
      if (err.status === 429) return NextResponse.json({ error: "The speech service is busy.", code: "busy" }, { status: 429 });
      if (err.status === 413) return NextResponse.json({ error: "Audio is too long." }, { status: 413 });
      if (err.status === 403 || err.status === 404) return NextResponse.json({ error: "You can't edit this notebook." }, { status: 403 });
      if (err.status === 503) return NextResponse.json({ error: "The speech service is unavailable right now." }, { status: 503 });
      if (err.status < 500) return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("Voice transcription via the backend failed", err);
    return NextResponse.json({ error: "Couldn't reach the speech service." }, { status: 502 });
  }
}
