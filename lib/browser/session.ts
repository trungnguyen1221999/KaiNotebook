import "server-only";

import Browserbase from "@browserbasehq/sdk";
import { and, eq, isNull } from "drizzle-orm";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

import { db, users } from "@/db";
import { userBrowserbase } from "@/lib/backend/service";

/**
 * Browserbase cloud browser sessions for the agent.
 *
 * - Each user has one Browserbase Context (saved cookies and storage) that every
 *   session loads and writes back on close, so sign-ins carry over.
 * - Sessions are `keepAlive`, so one can outlive the request that opened it
 *   while the user signs in, and the next run reconnects to it.
 * - A session closes after the agent's final answer, after `IDLE_MS` without
 *   activity, or at `HARD_TIMEOUT_S` at the latest.
 */

export const IDLE_MS = 2 * 60_000;
/** Browserbase ends the session by itself after this long, whatever happens here. */
const HARD_TIMEOUT_S = 15 * 60;
export const VIEWPORT = { width: 1280, height: 800 };

/** Browserbase credentials for one user: their own key if they added one, else the platform's. */
type BB = { client: Browserbase; apiKey: string; projectId: string | undefined };

const clients = new Map<string, Browserbase>();

async function bbFor(userId: string): Promise<BB | null> {
  const own = await userBrowserbase(userId);
  const apiKey = own?.apiKey ?? process.env.BROWSERBASE_API_KEY?.trim();
  if (!apiKey) return null;
  let client = clients.get(apiKey);
  if (!client) {
    client = new Browserbase({ apiKey });
    clients.set(apiKey, client);
  }
  return { client, apiKey, projectId: own ? own.projectId : process.env.BROWSERBASE_PROJECT_ID?.trim() || undefined };
}

async function requireBb(userId: string): Promise<BB> {
  const bb = await bbFor(userId);
  if (!bb) throw new Error("The cloud browser is not configured.");
  return bb;
}

/** Whether the cloud browser is available to this user (their own Browserbase key or the platform's). */
export async function browserEnabled(userId: string) {
  return (await bbFor(userId)) !== null;
}

export type LiveSession = {
  id: string;
  userId: string;
  liveUrl: string;
  browser: Browser;
  context: BrowserContext;
  page: Page;
  /** Runs currently using the session; the idle timer only counts while this is 0. */
  busy: number;
  timer: ReturnType<typeof setTimeout> | null;
};

// Kept on globalThis so dev-mode hot reloads don't orphan open sessions.
const store = globalThis as typeof globalThis & { __agentBrowsers?: Map<string, LiveSession> };
const sessions = (store.__agentBrowsers ??= new Map());

/* -------------------------------------------------------------------------- */
/* Contexts (persistent sign-ins)                                             */
/* -------------------------------------------------------------------------- */

async function contextFor(userId: string, fresh = false): Promise<string> {
  if (!fresh) {
    const [row] = await db.select({ id: users.browserContextId }).from(users).where(eq(users.id, userId)).limit(1);
    if (row?.id) return row.id;
  }
  const bb = await requireBb(userId);
  const { id } = await bb.client.contexts.create({ projectId: bb.projectId });
  // First writer wins, so two parallel first runs still end up sharing one context.
  const [saved] = await db
    .update(users)
    .set({ browserContextId: id })
    .where(fresh ? eq(users.id, userId) : and(eq(users.id, userId), isNull(users.browserContextId)))
    .returning({ id: users.browserContextId });
  if (saved?.id) return saved.id;
  const [row] = await db.select({ id: users.browserContextId }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.id ?? id;
}

/* -------------------------------------------------------------------------- */
/* Opening and reconnecting                                                    */
/* -------------------------------------------------------------------------- */

async function liveUrlOf(bb: BB, id: string) {
  const debug = await bb.client.sessions.debug(id);
  const url = new URL(debug.debuggerFullscreenUrl);
  // Our card shows the address itself; the embedded view is just the page.
  url.searchParams.set("navbar", "false");
  return url.toString();
}

async function connect(bb: BB, id: string, userId: string, connectUrl: string): Promise<LiveSession> {
  const [browser, liveUrl] = await Promise.all([chromium.connectOverCDP(connectUrl, { timeout: 20_000 }), liveUrlOf(bb, id)]);
  const context = browser.contexts()[0] ?? (await browser.newContext());
  const page = context.pages()[0] ?? (await context.newPage());
  const live: LiveSession = { id, userId, liveUrl, browser, context, page, busy: 0, timer: null };

  // The live view follows the first tab, so keep everything in it: links that
  // open a new tab are loaded in the main tab instead.
  context.on("page", (popup) => {
    if (popup === live.page) return;
    void (async () => {
      const target = await popup
        .waitForURL((u) => u.href !== "about:blank", { timeout: 5_000 })
        .then(() => popup.url())
        .catch(() => popup.url());
      await popup.close().catch(() => {});
      if (target && target !== "about:blank") await live.page.goto(target, { waitUntil: "domcontentloaded", timeout: 20_000 }).catch(() => {});
    })();
  });
  browser.on("disconnected", () => {
    if (sessions.get(id) === live) {
      if (live.timer) clearTimeout(live.timer);
      sessions.delete(id);
    }
  });

  page.setDefaultTimeout(8_000);
  page.setDefaultNavigationTimeout(25_000);
  sessions.set(id, live);
  return live;
}

/** Opens a new cloud browser for the user, signed in wherever they signed in before. */
export async function openSession(userId: string): Promise<LiveSession> {
  const bb = await requireBb(userId);
  const create = (contextId: string | null, keepAlive: boolean) =>
    bb.client.sessions.create({
      projectId: bb.projectId,
      keepAlive,
      api_timeout: HARD_TIMEOUT_S,
      userMetadata: { userId },
      browserSettings: {
        blockAds: true,
        solveCaptchas: true,
        viewport: VIEWPORT,
        ...(contextId ? { context: { id: contextId, persist: true } } : {}),
      },
    });

  const contextId = await contextFor(userId);
  // Fallbacks: keepAlive needs a paid plan, and a deleted context needs replacing.
  const attempts: (() => Promise<{ id: string; connectUrl: string }>)[] = [
    () => create(contextId, true),
    () => create(contextId, false),
    async () => create(await contextFor(userId, true), false),
  ];
  let lastError: unknown;
  for (const attempt of attempts) {
    try {
      const created = await attempt();
      return await connect(bb, created.id, userId, created.connectUrl);
    } catch (err) {
      lastError = err;
      console.warn("Browserbase session attempt failed", err instanceof Error ? err.message : err);
    }
  }
  throw lastError;
}

/** Reattaches to a session the user opened earlier (after a sign-in hand-off), or null if it has ended. */
export async function resumeSession(id: string, userId: string): Promise<LiveSession | null> {
  const known = sessions.get(id);
  if (known) {
    if (known.userId !== userId) return null;
    if (known.browser.isConnected()) {
      // The user may have switched tabs while in control: follow the newest one.
      const pages = known.context.pages();
      if (!pages.includes(known.page) && pages.length) known.page = pages[0];
      return known;
    }
    sessions.delete(id);
  }
  try {
    const bb = await requireBb(userId);
    const s = await bb.client.sessions.retrieve(id);
    if (s.status !== "RUNNING" || s.userMetadata?.userId !== userId) return null;
    const url = s.connectUrl ?? `wss://connect.browserbase.com?apiKey=${encodeURIComponent(bb.apiKey)}&sessionId=${id}`;
    return await connect(bb, id, userId, url);
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Activity and closing                                                         */
/* -------------------------------------------------------------------------- */

function arm(live: LiveSession) {
  if (live.timer) clearTimeout(live.timer);
  live.timer = null;
  if (live.busy > 0) return;
  live.timer = setTimeout(() => void closeSession(live.id, live.userId), IDLE_MS);
  live.timer.unref?.();
}

/** A run starts using the session: it is not idle until `release`. */
export function hold(live: LiveSession) {
  live.busy++;
  arm(live);
}

/** A run stops using the session; it closes after `IDLE_MS` unless used again. */
export function release(live: LiveSession) {
  live.busy = Math.max(0, live.busy - 1);
  arm(live);
}

/** Resets the idle timer, e.g. while the user is in control. False if the session is not the user's. */
export async function touchSession(id: string, userId: string) {
  const live = sessions.get(id);
  if (live) {
    if (live.userId !== userId) return false;
    arm(live);
    return true;
  }
  // Opened by another server instance: nothing to re-arm here.
  return owns(id, userId);
}

async function owns(id: string, userId: string) {
  try {
    const s = await (await requireBb(userId)).client.sessions.retrieve(id);
    return s.userMetadata?.userId === userId;
  } catch {
    return false;
  }
}

/**
 * Ends a session. Browserbase then saves its cookies and storage into the
 * user's context, which is what keeps them signed in next time.
 */
export async function closeSession(id: string, userId: string) {
  const live = sessions.get(id);
  if (live) {
    if (live.userId !== userId) return false;
    if (live.timer) clearTimeout(live.timer);
    sessions.delete(id);
  } else if (!(await owns(id, userId))) {
    return false;
  }
  const bb = await bbFor(userId);
  await bb?.client.sessions
    .update(id, { projectId: bb.projectId, status: "REQUEST_RELEASE" })
    .catch((err) => console.warn("Couldn't release Browserbase session", id, err instanceof Error ? err.message : err));
  await live?.browser.close().catch(() => {});
  return true;
}
