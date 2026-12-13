import "server-only";

import { db as platformDb, type Db } from "@/db";

/**
 * Notebooks, pages, elements and shares live in the .NET backend; this is the leftover access to the platform
 * database that the dashboard agent still uses until it moves to the backend too.
 */

export type Store = {
  db: Db;
  /** The user whose data this is. */
  ownerId: string;
};

export function platformStore(ownerId: string): Store {
  return { db: platformDb, ownerId };
}

/** The store holding `ownerId`'s data. `mode` is kept for call-site compatibility; it no longer changes anything. */
export async function storeFor(ownerId: string, _mode: "read" | "write" = "read"): Promise<Store> {
  return platformStore(ownerId);
}
