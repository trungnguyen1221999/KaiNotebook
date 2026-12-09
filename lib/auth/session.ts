import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";

import { db, users, type User } from "@/db";
import { fetchSession, type AuthUser } from "@/lib/auth/cloudhike";
import { GUEST_COOKIE, SESSION_COOKIE } from "@/lib/auth/constants";

const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

export async function setSessionCookie(token: string, expiresAt?: string) {
  const store = await cookies();
  const expires = expiresAt ? new Date(expiresAt) : undefined;
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...(expires && !Number.isNaN(expires.getTime())
      ? { expires }
      : { maxAge: SESSION_MAX_AGE }),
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

/**
 * Inserts or updates the local users row for a CloudHike user.
 * Keyed on email so a re-created auth account re-links to the same row.
 *
 * `verified: false` is for sign-up responses without a session: CloudHike returns a
 * decoy user for emails that already exist (anti-enumeration), so we only insert and
 * never overwrite an existing row from that data.
 */
export async function syncUser(
  authUser: AuthUser,
  provider: "email" | "google",
  { verified = true }: { verified?: boolean } = {},
) {
  const email = authUser.email.trim().toLowerCase();
  const insert = db.insert(users).values({
    authUserId: authUser.id,
    email,
    name: authUser.name ?? null,
    image: authUser.image ?? null,
    provider,
  });

  if (!verified) {
    const [row] = await insert.onConflictDoNothing().returning();
    return row ?? null;
  }

  const [row] = await insert
    .onConflictDoUpdate({
      target: users.email,
      set: {
        authUserId: authUser.id,
        // A name set in Settings wins; the provider's only fills an empty one.
        ...(authUser.name ? { name: sql`coalesce(${users.name}, ${authUser.name})` } : {}),
        ...(authUser.image ? { image: authUser.image } : {}),
        updatedAt: new Date(),
      },
    })
    .returning();
  return row;
}

/**
 * Finds or creates the local user row for a guest visitor. Sign-in isn't
 * required: `proxy.ts` assigns signed-out visitors a persistent anonymous id
 * cookie, and this turns that id into a normal user row so their notebooks
 * are kept across visits like any other account.
 */
async function getGuestUser(): Promise<User | null> {
  const store = await cookies();
  const guestId = store.get(GUEST_COOKIE)?.value;
  if (!guestId) return null;

  const authUserId = `guest:${guestId}`;
  const [existing] = await db.select().from(users).where(eq(users.authUserId, authUserId)).limit(1);
  if (existing) return existing;

  const [row] = await db
    .insert(users)
    .values({ authUserId, email: `${guestId}@guest.local`, name: "Guest", provider: "guest" })
    .onConflictDoNothing()
    .returning();
  if (row) return row;

  // Lost a race with a concurrent request creating the same row.
  const [created] = await db.select().from(users).where(eq(users.authUserId, authUserId)).limit(1);
  return created ?? null;
}

/**
 * The signed-in user for this request, verified against CloudHike Auth, or
 * the current guest when signed out. Memoized per request so multiple
 * callers share one network round-trip.
 */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const token = await getSessionToken();
  if (token) {
    try {
      const session = await fetchSession(token);
      if (session) {
        const [existing] = await db
          .select()
          .from(users)
          .where(eq(users.authUserId, session.user.id))
          .limit(1);
        return existing ?? (await syncUser(session.user, "email"));
      }
    } catch (err) {
      console.error("Could not verify session", err);
    }
  }
  return getGuestUser();
});

/**
 * Use in protected pages and actions. Guests are let through as a guest
 * user; this only redirects to sign-in for the rare request made outside
 * proxy.ts's matcher, before any guest id has been assigned.
 */
export async function requireUser(next?: string) {
  const user = await getCurrentUser();
  if (!user) {
    redirect(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in");
  }
  return user;
}
