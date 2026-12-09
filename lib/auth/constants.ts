export const SESSION_COOKIE = "an_session";
export const OAUTH_STATE_COOKIE = "an_oauth_state";
/** Persistent anonymous id assigned to signed-out visitors (proxy.ts) so guests keep their notebooks. */
export const GUEST_COOKIE = "an_guest";

export const DEFAULT_REDIRECT = "/dashboard";

/** Only allow same-origin relative paths as post-auth redirects (prevents open redirects). */
export function safeRedirect(path: string | null | undefined, fallback = DEFAULT_REDIRECT) {
  if (!path || typeof path !== "string") return fallback;
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return fallback;
  return path;
}
