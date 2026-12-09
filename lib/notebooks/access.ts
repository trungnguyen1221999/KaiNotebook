import "server-only";

import { and, eq } from "drizzle-orm";

import { notebookShares, notebooks, type NotebookRow, type User } from "@/db";
import { locateNotebook, type Store } from "@/lib/data/store";
import { isLinkAccess, isShareRole, type NotebookRole } from "@/lib/notebooks/sharing";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RANK: Record<NotebookRole, number> = { view: 1, edit: 2, owner: 3 };

/**
 * What `user` may do with a notebook: "owner", "edit" or "view", from (in
 * order) ownership, an email invite, or the notebook's link access. Null when
 * the notebook doesn't exist or the user has no access.
 *
 * Also returns the store holding the notebook (the owner's backend), which
 * every later read or write of it must use. `"write"` refuses while the
 * owner's data is moving to their own backend.
 */
export async function notebookAccess(
  user: Pick<User, "id" | "email">,
  notebookId: string,
  mode: "read" | "write" = "read",
): Promise<{ row: NotebookRow; role: NotebookRole; store: Store } | null> {
  if (!UUID.test(notebookId)) return null;
  const store = await locateNotebook(notebookId, mode);
  if (!store) return null;

  const [found] = await store.db
    .select({ notebook: notebooks, shareRole: notebookShares.role })
    .from(notebooks)
    .leftJoin(
      notebookShares,
      and(eq(notebookShares.notebookId, notebooks.id), eq(notebookShares.email, user.email.trim().toLowerCase())),
    )
    .where(eq(notebooks.id, notebookId))
    .limit(1);
  if (!found) return null;

  const { notebook: row, shareRole } = found;
  if (row.userId === user.id) return { row, role: "owner", store };

  const roles: NotebookRole[] = [];
  if (shareRole && isShareRole(shareRole)) roles.push(shareRole);
  if (isLinkAccess(row.linkAccess) && row.linkAccess !== "restricted") roles.push(row.linkAccess);
  if (!roles.length) return null;
  return { row, role: roles.reduce((a, b) => (RANK[b] > RANK[a] ? b : a)), store };
}

export const canEdit = (role: NotebookRole) => role === "owner" || role === "edit";
