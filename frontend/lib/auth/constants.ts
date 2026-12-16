export const SESSION_COOKIE = "an_session";
/** Guest id the backend issued, stored client-side (localStorage) to reclaim the same guest account later. */
export const GUEST_TOKEN_STORAGE_KEY = "an_guest_token";

export const DEFAULT_REDIRECT = "/dashboard";

/**
 * The backend's address. The browser always uses `NEXT_PUBLIC_API_URL`. The Next.js server may reach the backend by another address
 * (inside Docker it is a service name, not `localhost`), so it uses `BACKEND_URL` when that is set.
 */
export function backendUrl(path: string) {
  const serverUrl = typeof window === "undefined" ? process.env.BACKEND_URL : undefined;
  const base = (serverUrl || process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "");
  return `${base}${path}`;
}

/** Only allow same-origin relative paths as post-auth redirects (prevents open redirects). */
export function safeRedirect(path: string | null | undefined, fallback = DEFAULT_REDIRECT) {
  if (!path || typeof path !== "string") return fallback;
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return fallback;
  return path;
}
