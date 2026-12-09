import "server-only";

/**
 * Thin client for the CloudHike Auth HTTP API.
 * Docs: https://cloudhike.dev/docs/md/auth
 */

export type AuthUser = {
  id: string;
  email: string;
  name?: string | null;
  image?: string | null;
  emailVerified?: boolean;
};

export type AuthSession = {
  session: { id?: string; token?: string; expiresAt?: string } | null;
  user: AuthUser;
};

export class AuthApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "AuthApiError";
  }
}

function config() {
  const url = process.env.AUTH_URL;
  const key = process.env.AUTH_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("AUTH_URL and AUTH_PUBLISHABLE_KEY must be set in the environment.");
  }
  return { url: url.replace(/\/+$/, ""), key };
}

export function authBaseUrl() {
  return config().url;
}

async function request<T>(
  path: string,
  init: { method?: string; body?: unknown; token?: string } = {},
): Promise<T> {
  const { url, key } = config();
  const headers: Record<string, string> = { "x-api-key": key };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.token) headers.authorization = `Bearer ${init.token}`;

  let res: Response;
  try {
    res = await fetch(`${url}${path}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new AuthApiError("Could not reach the authentication service.", 503);
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      (data && typeof data.message === "string" && data.message) ||
      "Authentication request failed.";
    throw new AuthApiError(message, res.status);
  }
  return data as T;
}

export function signUpWithEmail(input: {
  name: string;
  email: string;
  password: string;
  /** Where the email-verification link sends the user back to. */
  callbackURL?: string;
}) {
  return request<{ token: string | null; user: AuthUser }>("/sign-up/email", {
    method: "POST",
    body: input,
  });
}

export function signInWithEmail(input: { email: string; password: string }) {
  return request<{ token: string; user: AuthUser }>("/sign-in/email", {
    method: "POST",
    body: input,
  });
}

/** Returns the session for a token, or null when it is invalid or expired. */
export async function fetchSession(token: string): Promise<AuthSession | null> {
  try {
    const data = await request<AuthSession | null>("/get-session", { token });
    return data?.user ? data : null;
  } catch (err) {
    if (err instanceof AuthApiError && err.status >= 500) throw err;
    return null;
  }
}

export async function signOutSession(token: string) {
  try {
    await request("/sign-out", { method: "POST", token, body: {} });
  } catch {
    // The local cookie is cleared regardless; a failed remote sign-out is not fatal.
  }
}
