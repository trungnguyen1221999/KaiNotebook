import "server-only";

import { and, desc, eq, ilike } from "drizzle-orm";

import { notebookShares, notebooks, type NotebookRow } from "@/db";
import { platformStore, storeFor, type Store } from "@/lib/data/store";
import { backendApi, backendApiOrNull, fromApiRole, fromApiTemplate, type NotebookApiDto, type NotebookContentApiDto } from "@/lib/notebooks/api";
import type { NotebookRole } from "@/lib/notebooks/sharing";
import type { NotebookDoc, PageElement } from "@/lib/notebooks/elements";
import { presignDownload } from "@/lib/storage/s3";
import { backendUrl } from "@/lib/auth/constants";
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

export type AccessibleNotebook = { id: string; title: string; emoji: string; template: PageTemplate; role: NotebookRole };

/**
 * A notebook the user can open, as its owner or through sharing, with their
 * role — from the .NET backend, which already checked their access. Null if
 * it doesn't exist or they have no access.
 */
export async function getAccessibleNotebook(id: string): Promise<AccessibleNotebook | null> {
  const res = await backendApiOrNull(`/api/notebooks/${id}`);
  if (!res) return null;
  const data = (await res.json()) as { notebook: NotebookApiDto; role: string };
  return {
    id: data.notebook.id,
    title: data.notebook.title,
    emoji: data.notebook.emoji,
    template: fromApiTemplate(data.notebook.template),
    role: fromApiRole(data.role),
  };
}

type Shared = Notebook & { role: NotebookRole };

export type InvitePreview = { title: string; emoji: string; ownerName: string | null };

/**
 * What a signed-out visitor may see of a notebook (title, emoji, owner's name) for the invite
 * sign-in page. Public on the backend, so no session is sent. Null if the notebook doesn't exist.
 */
export async function getInvitePreview(id: string): Promise<InvitePreview | null> {
  const res = await fetch(backendUrl(`/api/notebooks/${id}/invite-preview`), { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Could not load the invite (${res.status}).`);
  return (await res.json()) as InvitePreview;
}

/** Notebooks other people invited the user to by email, most recently updated first. A guest has no email, so never any. */
export async function getSharedNotebooks(user: { id: string; email: string | null }): Promise<Shared[]> {
  if (!user.email) return [];
  const email = user.email.trim().toLowerCase();
  const store = platformStore(user.id);
  const rows = await store.db
    .select({ notebook: notebooks, role: notebookShares.role })
    .from(notebookShares)
    .innerJoin(notebooks, eq(notebooks.id, notebookShares.notebookId))
    .where(eq(notebookShares.email, email));

  const shared = await Promise.all(
    rows
      .filter((r) => r.notebook.userId !== user.id)
      .map(async (r) => ({ ...(await toNotebook(store, r.notebook)), role: r.role === "edit" ? ("edit" as const) : ("view" as const) })),
  );
  return shared.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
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

/** A notebook's pages and elements, read from the .NET backend (which already checked the caller's access). */
export async function getNotebookContent(notebookId: string): Promise<NotebookDoc> {
  const res = await backendApi(`/api/notebooks/${notebookId}/content`);
  const data = (await res.json()) as NotebookContentApiDto;

  return {
    pages: [...data.pages]
      .sort((a, b) => a.position - b.position)
      .map((p) => ({ id: p.id, template: fromApiTemplate(p.template) })),
    elements: data.elements.map(
      (e) =>
        ({
          id: e.id,
          pageId: e.pageId,
          type: e.type,
          x: e.x,
          y: e.y,
          w: e.width,
          h: e.height,
          z: e.zIndex,
          data: JSON.parse(e.dataJson),
        }) as PageElement,
    ),
  };
}
