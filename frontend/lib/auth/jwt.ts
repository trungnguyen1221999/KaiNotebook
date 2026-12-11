/**
 * Decodes a JWT's payload without verifying its signature. Safe here because
 * the token only ever comes from our own HttpOnly session cookie (set by
 * app/api/auth/session/route.ts right after the backend issues it) — never
 * from user input. Any backend endpoint the app calls re-validates the
 * signature itself; this is only used to read claims for rendering the UI.
 */
export function decodeJwtPayload<T = Record<string, unknown>>(token: string): T | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(payload.length + ((4 - (payload.length % 4)) % 4), "=");
    const json = Buffer.from(base64, "base64").toString("utf-8");
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}
