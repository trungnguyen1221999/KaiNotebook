import "server-only";

import { db as platformDb, type Db } from "@/db";
import { platformJobs, type JobsCreds } from "@/lib/scheduler/jobs";

/**
 * Everyone's notebooks, pages, elements, shares, scheduled tasks and runs
 * live on this one platform database — there's no per-user backend to choose
 * between. Uploaded files are handled by the .NET backend, not here.
 */

export type Store = {
  db: Db;
  /** The user whose data this is. */
  ownerId: string;
  jobs: JobsCreds | null;
};

export function platformStore(ownerId: string): Store {
  return { db: platformDb, ownerId, jobs: platformJobs() };
}

/** The store holding `ownerId`'s data. `mode` is kept for call-site compatibility; it no longer changes anything. */
export async function storeFor(ownerId: string, _mode: "read" | "write" = "read"): Promise<Store> {
  return platformStore(ownerId);
}
