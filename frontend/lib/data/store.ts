import "server-only";

import { eq } from "drizzle-orm";

import { db as platformDb, notebooks, type Db } from "@/db";
import { platformJobs, type JobsCreds } from "@/lib/scheduler/jobs";
import { platformBucket, type Bucket } from "@/lib/storage/s3";

/**
 * Everyone's notebooks, pages, elements, shares, scheduled tasks, runs and
 * uploaded files live on this one platform database/bucket — there's no
 * per-user backend to choose between.
 */

export type Store = {
  db: Db;
  /** The user whose data this is. */
  ownerId: string;
  /** The file bucket. Throws when storage isn't configured. */
  bucket: () => Bucket;
  jobs: JobsCreds | null;
  /** Kept for call sites that pass an email service through `Store`; always the platform's. */
  email: { url: string; key: string } | null;
};

export function platformStore(ownerId: string): Store {
  return { db: platformDb, ownerId, bucket: platformBucket, jobs: platformJobs(), email: null };
}

/** The store holding `ownerId`'s data. `mode` is kept for call-site compatibility; it no longer changes anything. */
export async function storeFor(ownerId: string, _mode: "read" | "write" = "read"): Promise<Store> {
  return platformStore(ownerId);
}

/** The store holding a notebook, found from its id alone, or null when it doesn't exist. */
export async function locateNotebook(notebookId: string, mode: "read" | "write" = "read"): Promise<Store | null> {
  const [row] = await platformDb.select({ ownerId: notebooks.userId }).from(notebooks).where(eq(notebooks.id, notebookId)).limit(1);
  return row ? storeFor(row.ownerId, mode) : null;
}

/** The owner a storage key belongs to (`covers/<owner>/…` or `notebooks/<owner>/…`). */
export function ownerOfKey(key: string): string | null {
  return /^(?:covers|notebooks)\/([0-9a-f-]{36})\//i.exec(key)?.[1] ?? null;
}
