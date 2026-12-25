import "server-only";

import { backendUrl } from "@/lib/auth/constants";
import {
  backendApi,
  backendApiOrNull,
  fromApiCover,
  fromApiRole,
  fromApiSlots,
  fromApiTemplate,
  type NotebookApiDto,
  type NotebookContentApiDto,
} from "@/lib/notebooks/api";
import type { NotebookRole } from "@/lib/notebooks/sharing";
import type { NotebookDoc, PageElement } from "@/lib/notebooks/elements";
import type { NotebookCover } from "@/lib/notebooks/covers";
import { indexTemplates, type CustomTemplate, type CustomTemplates, type TemplateKey } from "@/lib/notebooks/templates";

export type Notebook = {
  id: string;
  title: string;
  emoji: string;
  cover: NotebookCover;
  /** Signed URL for a custom cover image (expires after an hour). */
  coverImageUrl: string | null;
  template: TemplateKey;
  noteCount: number;
  updatedAt: Date;
};

function toNotebook(dto: NotebookApiDto): Notebook {
  return {
    id: dto.id,
    title: dto.title,
    emoji: dto.emoji,
    cover: fromApiCover(dto.cover.preset),
    coverImageUrl: dto.coverImageUrl,
    template: fromApiTemplate(dto.template, dto.customTemplateId),
    // TODO: count pages once the backend returns it.
    noteCount: 0,
    updatedAt: new Date(dto.updatedAt),
  };
}

/** The signed-in user's own notebooks, most recently updated first; `query` filters by title. */
export async function getNotebooks(query?: string): Promise<Notebook[]> {
  const q = query?.trim();
  const res = await backendApi(`/api/notebooks${q ? `?search=${encodeURIComponent(q)}` : ""}`);
  return ((await res.json()) as NotebookApiDto[]).map(toNotebook);
}

export type AccessibleNotebook = { id: string; title: string; emoji: string; template: TemplateKey; role: NotebookRole };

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
    template: fromApiTemplate(data.notebook.template, data.notebook.customTemplateId),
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
export async function getSharedNotebooks(): Promise<Shared[]> {
  const res = await backendApi("/api/notebooks/shared");
  const rows = (await res.json()) as { notebook: NotebookApiDto; role: string }[];
  return rows
    .map((r) => ({ ...toNotebook(r.notebook), role: fromApiRole(r.role) }))
}

/** The sample notebooks the app provides, in reading order. Anyone signed in can open them, but not change them. `art` names the drawing shown as the cover. */
export async function getSampleNotebooks(): Promise<(Shared & { art: string })[]> {
  const res = await backendApi("/api/notebooks/samples");
  const rows = (await res.json()) as { notebook: NotebookApiDto; role: string; art: string }[];
  return rows.map((r) => ({ ...toNotebook(r.notebook), role: fromApiRole(r.role), art: r.art }));
}

/**
 * A notebook's pages and elements, read from the .NET backend (which already checked the caller's access), with the admin-made templates its
 * pages use (even ones no longer offered, so the pages can still be drawn).
 */
export async function getNotebookContent(notebookId: string): Promise<{ doc: NotebookDoc; customTemplates: CustomTemplates }> {
  const res = await backendApi(`/api/notebooks/${notebookId}/content`);
  const data = (await res.json()) as NotebookContentApiDto;

  const doc: NotebookDoc = {
    pages: [...data.pages]
      .sort((a, b) => a.position - b.position)
      .map((p) => ({ id: p.id, template: fromApiTemplate(p.template, p.customTemplateId), slots: fromApiSlots(p.slots) })),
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

  return { doc, customTemplates: indexTemplates(data.customTemplates ?? []) };
}

/** The templates people can choose, for the pickers: admin-made ones and the ones the app started with. If the backend can't be reached it returns none. */
export async function getPublishedTemplates(): Promise<CustomTemplate[]> {
  try {
    return (await (await backendApi("/api/templates")).json()) as CustomTemplate[];
  } catch (err) {
    console.error("getPublishedTemplates failed", err);
    return [];
  }
}

/** The same list for the public pages (no account needed), kept for a minute so the landing page doesn't ask the backend on every visit. */
export async function getPublicTemplates(): Promise<CustomTemplate[]> {
  try {
    const res = await fetch(backendUrl("/api/templates"), { next: { revalidate: 60 } });
    return res.ok ? ((await res.json()) as CustomTemplate[]) : [];
  } catch (err) {
    console.error("getPublicTemplates failed", err);
    return [];
  }
}
