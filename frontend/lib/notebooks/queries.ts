import "server-only";

import { and, asc, desc, eq, ilike, inArray } from "drizzle-orm";

import { db as platformDb, notebookShares, notebooks, pageElements, pages, shareDirectory, type NotebookRow, type User } from "@/db";
import { platformStore, storeFor, type Store } from "@/lib/data/store";
import { notebookAccess } from "@/lib/notebooks/access";
import type { NotebookRole } from "@/lib/notebooks/sharing";
import { ELEMENT_TYPES, type NotebookDoc, type PageElement } from "@/lib/notebooks/elements";
import { presignDownload } from "@/lib/storage/s3";
import { isCover, type NotebookCover } from "@/lib/notebooks/covers";
import { isTemplate, type PageTemplate } from "@/lib/notebooks/templates";

export type Notebook = {
  id: string;
  title: string;
  emoji: string;
  cover: NotebookCover;
  /** Presigned URL for a custom cover image (expires after an hour). */
  coverImageUrl: string | null;
  template: PageTemplate;
  noteCount: number;
  updatedAt: Date;
};

/** Escape LIKE wildcards so a search for "50%" matches literally. */
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function getNotebooks(userId: string, query?: string): Promise<Notebook[]> {
  const q = query?.trim();
  const store = await storeFor(userId);
  const rows = await store.db
    .select()
    .from(notebooks)
    .where(
      and(
        eq(notebooks.userId, userId),
        q ? ilike(notebooks.title, `%${escapeLike(q)}%`) : undefined,
      ),
    )
    .orderBy(desc(notebooks.updatedAt));

  return Promise.all(rows.map((row) => toNotebook(store, row)));
}

/**
 * A notebook the user can open, as its owner or through sharing, with their
 * role and the store that holds it (server only: never pass `store` to the client).
 * Null if it doesn't exist or they have no access.
 */
export async function getAccessibleNotebook(
  user: Pick<User, "id" | "email">,
  id: string,
): Promise<(Notebook & { role: NotebookRole; store: Store }) | null> {
  const access = await notebookAccess(user, id);
  return access ? { ...(await toNotebook(access.store, access.row)), role: access.role, store: access.store } : null;
}

type Shared = Notebook & { role: NotebookRole };

/**
 * Notebooks other people invited the user to by email, most recently updated
 * first: from the platform, plus those on other users' own backends (found
 * through the platform's share directory).
 */
export async function getSharedNotebooks(user: Pick<User, "id" | "email">): Promise<Shared[]> {
  const email = user.email.trim().toLowerCase();
  const sharedFrom = async (store: Store, ids?: string[]) => {
    const rows = await store.db
      .select({ notebook: notebooks, role: notebookShares.role })
      .from(notebookShares)
      .innerJoin(notebooks, eq(notebooks.id, notebookShares.notebookId))
      .where(and(eq(notebookShares.email, email), ids ? inArray(notebookShares.notebookId, ids) : undefined));
    return Promise.all(
      rows
        .filter((r) => r.notebook.userId !== user.id)
        .map(async (r) => ({ ...(await toNotebook(store, r.notebook)), role: r.role === "edit" ? ("edit" as const) : ("view" as const) })),
    );
  };

  const remote = await platformDb
    .select({ notebookId: shareDirectory.notebookId, ownerId: shareDirectory.ownerId })
    .from(shareDirectory)
    .where(eq(shareDirectory.email, email));
  const byOwner = new Map<string, string[]>();
  for (const r of remote) byOwner.set(r.ownerId, [...(byOwner.get(r.ownerId) ?? []), r.notebookId]);

  const lists = await Promise.all([
    // Notebooks still on the platform (their owners haven't moved to their own backend).
    sharedFrom(platformStore(user.id)).catch(() => [] as Shared[]),
    ...[...byOwner].map(async ([ownerId, ids]) => {
      try {
        const store = await storeFor(ownerId);
        return store.own ? await sharedFrom(store, ids) : [];
      } catch (err) {
        // One unreachable backend shouldn't hide the rest.
        console.warn("Couldn't read notebooks shared from a user's own backend", err instanceof Error ? err.message : err);
        return [];
      }
    }),
  ]);
  return lists.flat().sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}


async function toNotebook(store: Store, row: NotebookRow): Promise<Notebook> {
  return {
    id: row.id,
    title: row.title,
    emoji: row.emoji,
    cover: isCover(row.cover) ? row.cover : "indigo",
    coverImageUrl: row.coverImageKey
      ? await presignDownload(store.bucket(), row.coverImageKey).catch((err) => {
          console.error("Could not sign cover image URL", err);
          return null;
        })
      : null,
    template: isTemplate(row.template) ? row.template : "blank",
    // TODO: count pages once the pages table lands.
    noteCount: 0,
    updatedAt: row.updatedAt,
  };
}

/**
 * The pages and elements of a notebook the caller has already verified the
 * user may open, from the store that holds it. A notebook without pages (made
 * before pages were stored) gets its first page here.
 */
export async function getNotebookContent(store: Store, notebookId: string, template: PageTemplate): Promise<NotebookDoc> {
  const { db } = store;
  let pageRows = await db
    .select({ id: pages.id, template: pages.template })
    .from(pages)
    .where(eq(pages.notebookId, notebookId))
    .orderBy(asc(pages.position), asc(pages.createdAt));

  if (pageRows.length === 0) {
    pageRows = await db
      .insert(pages)
      .values({ notebookId, position: 0, template })
      .returning({ id: pages.id, template: pages.template });
  }

  const elementRows = await db
    .select()
    .from(pageElements)
    .where(
      inArray(
        pageElements.pageId,
        pageRows.map((p) => p.id),
      ),
    )
    .orderBy(asc(pageElements.z));

  const types = new Set<string>(ELEMENT_TYPES);
  return {
    pages: pageRows.map((p) => ({ id: p.id, template: isTemplate(p.template) ? p.template : "blank" })),
    elements: elementRows
      .filter((r) => types.has(r.type))
      .map((r) => ({ id: r.id, pageId: r.pageId, type: r.type, x: r.x, y: r.y, w: r.w, h: r.h, z: r.z, data: r.data }) as PageElement),
  };
}
