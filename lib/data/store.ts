import "server-only";

import path from "node:path";
import { cache } from "react";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

import { backendConnections, db as platformDb, notebookDirectory, notebooks, shareDirectory, type Db } from "@/db";
import * as schema from "@/db/schema";
import { unseal } from "@/lib/backend/config";
import { platformJobs, type JobsCreds } from "@/lib/scheduler/jobs";
import { bucketFromEnv, platformBucket, type Bucket } from "@/lib/storage/s3";

/**
 * Where a user's data lives. Notebooks, pages, elements, shares, scheduled
 * tasks, runs and uploaded files all belong to one owner and are stored on
 * that owner's backend:
 * - the platform's (this server's .env) by default, or
 * - their own CloudHike backend once they connected it and their data moved
 *   there (`backend_connections.data_status = "own"`).
 *
 * Sign-in and user profiles always stay on the platform. So does a small
 * directory of which notebook ids (and share emails) live on which user's
 * backend, so links and "Shared with you" work across backends.
 */

export type Store = {
  db: Db;
  /** The user whose data this is. */
  ownerId: string;
  /** True when this is the owner's own CloudHike backend. */
  own: boolean;
  /** Their file bucket. Throws when storage isn't configured. */
  bucket: () => Bucket;
  jobs: JobsCreds | null;
  /** Their own email service, or null to send from the platform's. */
  email: { url: string; key: string } | null;
};

/** Thrown for writes while the owner's data is moving to their own backend. */
export class DataMovingError extends Error {
  constructor() {
    super("Your notebooks are moving to your own backend. Try again in a few seconds.");
    this.name = "DataMovingError";
  }
}

/** A move that has said nothing for this long died; the data is still on the platform. */
export const MOVE_STALE_MS = 15 * 60_000;

/* -------------------------------------------------------------------------- */
/* Own databases                                                              */
/* -------------------------------------------------------------------------- */

export type BackendEnv = Record<string, string>;

const MIGRATIONS = path.join(process.cwd(), "drizzle");

type OwnDb = { db: Db; ready: Promise<void> };
const g = globalThis as typeof globalThis & { __ownDbs?: Map<string, OwnDb> };
const ownDbs = (g.__ownDbs ??= new Map());

/**
 * A connection to a user's own Postgres, with this app's schema applied (once
 * per server process; drizzle skips migrations that already ran).
 */
export function ownDatabase(env: BackendEnv): OwnDb {
  const url = env.DATABASE_URL;
  if (!url) throw new Error("Your backend's database isn't ready yet.");
  const hit = ownDbs.get(url);
  if (hit) return hit;

  const client = postgres(url, { prepare: false, max: 5, idle_timeout: 30, connect_timeout: 15, onnotice: () => {} });
  const ready = (async () => {
    const direct = postgres(env.DIRECT_URL || url, { prepare: false, max: 1, connect_timeout: 15, onnotice: () => {} });
    try {
      await migrate(drizzle({ client: direct }), { migrationsFolder: MIGRATIONS });
    } finally {
      await direct.end({ timeout: 5 }).catch(() => {});
    }
  })();
  const entry: OwnDb = { db: drizzle({ client, schema }), ready };
  ownDbs.set(url, entry);
  // A failed setup is retried by the next request instead of being cached.
  ready.catch(() => {
    if (ownDbs.get(url) === entry) ownDbs.delete(url);
  });
  return entry;
}

export function secretsOf(sealed: string | null): BackendEnv | null {
  const json = sealed ? unseal(sealed) : null;
  if (!json) return null;
  try {
    return JSON.parse(json) as BackendEnv;
  } catch {
    return null;
  }
}

export function jobsFromEnv(env: BackendEnv, ownerId: string): JobsCreds | null {
  const url = env.JOBS_API_URL?.trim();
  const key = env.JOBS_API_KEY?.trim();
  return url && key ? { url: url.replace(/\/+$/, ""), key, ownerId } : null;
}

/* -------------------------------------------------------------------------- */
/* Resolving                                                                  */
/* -------------------------------------------------------------------------- */

const connectionOf = cache(async (ownerId: string) => {
  const [row] = await platformDb
    .select({ dataStatus: backendConnections.dataStatus, dataStatusAt: backendConnections.dataStatusAt, secrets: backendConnections.secrets })
    .from(backendConnections)
    .where(eq(backendConnections.userId, ownerId))
    .limit(1);
  return row ?? null;
});

export function platformStore(ownerId: string): Store {
  return { db: platformDb, ownerId, own: false, bucket: platformBucket, jobs: platformJobs(), email: null };
}

export function ownStore(ownerId: string, env: BackendEnv, db: Db): Store {
  const email = env.EMAIL_API_URL && env.EMAIL_API_KEY ? { url: env.EMAIL_API_URL.replace(/\/+$/, ""), key: env.EMAIL_API_KEY } : null;
  return {
    db,
    ownerId,
    own: true,
    bucket: () => {
      const b = bucketFromEnv(env);
      if (!b) throw new Error("Your backend's storage isn't ready yet.");
      return b;
    },
    jobs: jobsFromEnv(env, ownerId),
    email,
  };
}

/**
 * The store holding `ownerId`'s data. Pass `"write"` for anything that changes
 * data: it throws `DataMovingError` while their data is being moved.
 */
export async function storeFor(ownerId: string, mode: "read" | "write" = "read"): Promise<Store> {
  const row = await connectionOf(ownerId);
  if (row?.dataStatus === "moving" && row.dataStatusAt && Date.now() - row.dataStatusAt.getTime() < MOVE_STALE_MS) {
    if (mode === "write") throw new DataMovingError();
    return platformStore(ownerId);
  }
  if (row?.dataStatus !== "own") return platformStore(ownerId);

  const env = secretsOf(row.secrets);
  if (!env?.DATABASE_URL) throw new Error("Couldn't reach your CloudHike backend. Reconnect it from the dashboard.");
  const own = ownDatabase(env);
  await own.ready;
  return ownStore(ownerId, env, own.db);
}

/** The store holding a notebook, found from its id alone, or null when it doesn't exist. */
export async function locateNotebook(notebookId: string, mode: "read" | "write" = "read"): Promise<Store | null> {
  const [dir] = await platformDb
    .select({ ownerId: notebookDirectory.ownerId })
    .from(notebookDirectory)
    .where(eq(notebookDirectory.notebookId, notebookId))
    .limit(1);
  if (dir) return storeFor(dir.ownerId, mode);

  const [row] = await platformDb.select({ ownerId: notebooks.userId }).from(notebooks).where(eq(notebooks.id, notebookId)).limit(1);
  return row ? storeFor(row.ownerId, mode) : null;
}

/** The owner a storage key belongs to (`covers/<owner>/…` or `notebooks/<owner>/…`). */
export function ownerOfKey(key: string): string | null {
  return /^(?:covers|notebooks)\/([0-9a-f-]{36})\//i.exec(key)?.[1] ?? null;
}

/* -------------------------------------------------------------------------- */
/* Directory (platform side, for notebooks on users' own backends)            */
/* -------------------------------------------------------------------------- */

export async function registerNotebook(store: Store, notebookId: string) {
  if (!store.own) return;
  await platformDb.insert(notebookDirectory).values({ notebookId, ownerId: store.ownerId }).onConflictDoNothing();
}

export async function unregisterNotebook(store: Store, notebookId: string) {
  if (!store.own) return;
  await platformDb.delete(shareDirectory).where(eq(shareDirectory.notebookId, notebookId));
  await platformDb.delete(notebookDirectory).where(eq(notebookDirectory.notebookId, notebookId));
}

/** Records (or forgets) who a notebook on an own backend is shared with. */
export async function syncShareDirectory(store: Store, notebookId: string, emails: string[], shared: boolean) {
  if (!store.own || !emails.length) return;
  if (shared) {
    await platformDb
      .insert(shareDirectory)
      .values(emails.map((email) => ({ notebookId, email, ownerId: store.ownerId })))
      .onConflictDoNothing();
  } else {
    await platformDb.delete(shareDirectory).where(and(eq(shareDirectory.notebookId, notebookId), inArray(shareDirectory.email, emails)));
  }
}
