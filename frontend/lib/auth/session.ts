import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { decodeJwtPayload } from "@/lib/auth/jwt";
import { SESSION_COOKIE } from "@/lib/auth/constants";

const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

export type AuthUser = {
  id: string;
  email: string | null;
  name: string | null;
  /** Alias of the JWT's avatar claim, kept under the old field name a lot of components already use. */
  image: string | null;
  role: "Admin" | "Member" | "DemoAdmin";
  accountType: "Google" | "Guest";
};

export async function setSessionCookie(token: string) {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export async function getSessionToken() {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

type JwtClaims = {
  sub: string;
  email?: string;
  name?: string;
  picture?: string;
  account_type?: "Google" | "Guest";
  "http://schemas.microsoft.com/ws/2008/06/identity/claims/role"?: "Admin" | "Member" | "DemoAdmin";
  exp?: number;
};

/**
 * The signed-in user for this request, read straight from the backend's JWT
 * (no database call — the Users table now belongs entirely to the .NET
 * backend). Memoized per request so multiple callers share one decode.
 */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const token = await getSessionToken();
  if (!token) return null;

  const claims = decodeJwtPayload<JwtClaims>(token);
  if (!claims?.sub) return null;

  // A stateless JWT can't be revoked server-side; an expired one is simply treated as signed out.
  if (claims.exp && claims.exp * 1000 < Date.now()) return null;

  return {
    id: claims.sub,
    email: claims.email ?? null,
    name: claims.name ?? null,
    image: claims.picture ?? null,
    role: claims["http://schemas.microsoft.com/ws/2008/06/identity/claims/role"] ?? "Member",
    accountType: claims.account_type ?? "Guest",
  };
});

/**
 * Use in protected pages and actions. Redirects to sign-in when there's no
 * session at all (signed out, no guest session started yet).
 */
export async function requireUser(next?: string) {
  const user = await getCurrentUser();
  if (!user) {
    redirect(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in");
  }
  return user;
}
