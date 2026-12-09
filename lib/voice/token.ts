import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Voice-note sessions. Starting a session verifies the user, their edit access
 * and their plan once (a remote auth round-trip plus a few queries); it then
 * hands out a short-lived signed token so each transcription request during
 * the recording only needs a cheap HMAC check, keeping latency low.
 */

export type VoiceClaims = { userId: string; notebookId: string; exp: number };

/** How long one recording session may keep transcribing. */
export const VOICE_SESSION_MS = 3 * 60 * 60 * 1000;

export const fishApiKey = () => process.env.FISH_AUDIO_API_KEY?.trim() || null;

function key() {
  const secret = fishApiKey();
  if (!secret) throw new Error("FISH_AUDIO_API_KEY is not set.");
  return createHash("sha256").update(`voice-session:${secret}`).digest();
}

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");

export function signVoiceToken(claims: Omit<VoiceClaims, "exp">, ttl = VOICE_SESSION_MS): { token: string; expiresAt: number } {
  const exp = Date.now() + ttl;
  const body = b64(JSON.stringify({ ...claims, exp }));
  const sig = createHmac("sha256", key()).update(body).digest("base64url");
  return { token: `${body}.${sig}`, expiresAt: exp };
}

export function verifyVoiceToken(token: string | null): VoiceClaims | "expired" | null {
  if (!token || token.length > 1024) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", key()).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as VoiceClaims;
    if (typeof claims.userId !== "string" || typeof claims.notebookId !== "string" || typeof claims.exp !== "number") return null;
    return claims.exp < Date.now() ? "expired" : claims;
  } catch {
    return null;
  }
}
