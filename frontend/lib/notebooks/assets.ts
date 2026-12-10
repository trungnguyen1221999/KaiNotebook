import "server-only";

import type { User } from "@/db";
import { storeFor, type Store } from "@/lib/data/store";
import { notebookAccess } from "@/lib/notebooks/access";

/** `notebooks/<ownerId>/<notebookId>/<file>` */
const KEY = /^notebooks\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/[^/]+$/i;

/**
 * The store holding an upload, when `user` may read it: their own, or one in
 * a notebook shared with them. Null otherwise. Throws when the owner's
 * backend can't be reached.
 */
export async function assetStore(user: Pick<User, "id" | "email">, key: string): Promise<Store | null> {
  if (key.includes("..") || key.length > 300) return null;
  // Files live in the bucket of the notebook owner's backend.
  if (key.startsWith(`notebooks/${user.id}/`)) return storeFor(user.id);
  // Someone else's upload: allowed when it belongs to a notebook shared with this user.
  const match = KEY.exec(key);
  const access = match ? await notebookAccess(user, match[2]) : null;
  return access && access.row.userId === match![1] ? access.store : null;
}
