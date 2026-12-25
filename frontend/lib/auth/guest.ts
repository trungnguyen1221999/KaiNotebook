import { GUEST_TOKEN_STORAGE_KEY, backendUrl, safeRedirect } from "@/lib/auth/constants";

const FAILED = "Could not continue as guest. Please try again.";

/**
 * Reclaims the visitor's existing guest account (if localStorage has one) or creates a brand new one, then stores the session the same way
 * Google sign-in does — through our own /api/auth/session route, as an HTTP-only cookie. Returns where to go next. Throws with a message
 * fit to show.
 */
export async function startGuestSession(next?: string): Promise<string> {
  const existingGuestToken = window.localStorage.getItem(GUEST_TOKEN_STORAGE_KEY);
  const guestRes = await fetch(backendUrl("/api/auth/guest"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(existingGuestToken),
  });
  if (!guestRes.ok) {
    // 429: too many guest accounts from this network; the backend's message says so.
    const message = guestRes.status === 429 ? await guestRes.json().catch(() => null) : null;
    throw new Error(typeof message === "string" ? message : FAILED);
  }
  const { token, guestToken } = await guestRes.json();

  if (guestToken) window.localStorage.setItem(GUEST_TOKEN_STORAGE_KEY, guestToken);

  const sessionRes = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, next }),
  });
  const data = await sessionRes.json().catch(() => ({}));
  if (!sessionRes.ok) throw new Error(data.message || FAILED);

  return data.redirectTo || safeRedirect(next);
}
