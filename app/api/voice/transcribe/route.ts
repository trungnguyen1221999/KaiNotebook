import { NextResponse, type NextRequest } from "next/server";

import { fishApiKey, verifyVoiceToken } from "@/lib/voice/token";

export const runtime = "nodejs";
export const maxDuration = 60;

const FISH_ASR_URL = "https://api.fish.audio/v1/asr";
/** The client sends 16 kHz mono 16-bit WAV phrases of at most ~20 s (≈640 KB). */
const MAX_BYTES = 2 * 1024 * 1024;
const LANGUAGE = /^[a-z]{2}$/;

/**
 * Transcribes one spoken phrase with Fish Audio speech-to-text.
 *
 * The browser only sends audio its voice activity detector judged to be
 * speech, so silence is never uploaded or billed. The body is the raw WAV;
 * `x-voice-token` comes from /api/voice/session. `?lang=en` is an optional
 * ISO 639-1 hint (Fish Audio auto-detects without it).
 */
export async function POST(request: NextRequest) {
  const apiKey = fishApiKey();
  if (!apiKey) return NextResponse.json({ error: "Voice notes are not configured." }, { status: 503 });

  const claims = verifyVoiceToken(request.headers.get("x-voice-token"));
  if (claims === "expired") return NextResponse.json({ error: "The recording session expired.", code: "session_expired" }, { status: 401 });
  if (!claims) return NextResponse.json({ error: "Start a recording first." }, { status: 401 });

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) return NextResponse.json({ error: "Audio is too long." }, { status: 413 });
  const audio = await request.arrayBuffer().catch(() => null);
  if (!audio || audio.byteLength < 64) return NextResponse.json({ error: "No audio." }, { status: 400 });
  if (audio.byteLength > MAX_BYTES) return NextResponse.json({ error: "Audio is too long." }, { status: 413 });

  const form = new FormData();
  form.append("audio", new Blob([audio], { type: "audio/wav" }), "phrase.wav");
  form.append("ignore_timestamps", "true");
  // Notes want plain prose: no "[laughter]" cues or speaker markers.
  form.append("tag_audio_events", "false");
  form.append("diarize", "false");
  const lang = request.nextUrl.searchParams.get("lang");
  if (lang && LANGUAGE.test(lang)) form.append("language", lang);

  let res: Response;
  try {
    res = await fetch(FISH_ASR_URL, {
      method: "POST",
      // The model is chosen by header; transcribe-1-pro accepts WAV and is the most accurate.
      headers: { authorization: `Bearer ${apiKey}`, model: "transcribe-1-pro" },
      body: form,
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(45_000)]),
    });
  } catch (err) {
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    console.error("Fish Audio request failed", err);
    return NextResponse.json({ error: "Couldn't reach the speech service." }, { status: 502 });
  }

  const data = (await res.json().catch(() => null)) as { text?: unknown; code?: unknown; message?: unknown } | null;
  if (!res.ok) {
    // Too-short or unreadable clips just mean there was nothing to write.
    if (data?.code === "audio_too_short" || data?.code === "invalid_audio") return NextResponse.json({ text: "" });
    if (res.status === 429) return NextResponse.json({ error: "The speech service is busy.", code: "busy" }, { status: 429 });
    console.error("Fish Audio ASR error", res.status, data?.code, data?.message);
    if (res.status === 401 || res.status === 402) return NextResponse.json({ error: "The speech service is unavailable right now." }, { status: 503 });
    return NextResponse.json({ error: "Couldn't transcribe that phrase." }, { status: res.status >= 500 ? 502 : 400 });
  }

  return NextResponse.json({ text: cleanTranscript(typeof data?.text === "string" ? data.text : "") });
}

/** Strips any speaker or event markers and normalises spacing. */
function cleanTranscript(text: string) {
  return text
    .replace(/<\|[^|]*\|>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
