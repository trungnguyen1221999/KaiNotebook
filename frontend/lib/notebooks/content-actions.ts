"use server";

import { z } from "zod";

import { requireUser } from "@/lib/auth/session";
import {
  BackendApiError,
  backendApi,
  fromApiSlots,
  toApiTemplate,
  type PageApiDto,
  type UploadTicketApiDto,
} from "@/lib/notebooks/api";
import { saveSchema, type PageSlot, type SaveInput } from "@/lib/notebooks/elements";
import type { PageTemplate } from "@/lib/notebooks/templates";

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

/**
 * Applies a batch of workspace changes: the page order (when it changed),
 * deleted pages, and changed or deleted elements. The .NET backend applies it
 * in one transaction (and checks the caller's edit access) so a reload never
 * sees half a save.
 */
export async function saveNotebookContent(input: SaveInput): Promise<Result<object>> {
  await requireUser();

  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Some changes could not be read. Reload and try again." };
  const { notebookId, pages, deletedPageIds, upserts, deletedElementIds } = parsed.data;

  try {
    await backendApi(`/api/notebooks/${notebookId}/content`, {
      method: "POST",
      body: JSON.stringify({
        pages: pages?.map((p, i) => ({ id: p.id, position: i, template: toApiTemplate(p.template as PageTemplate) })),
        deletedPageIds,
        upserts: upserts.map((el) => ({
          id: el.id,
          pageId: el.pageId,
          type: el.type,
          x: el.x,
          y: el.y,
          width: el.w,
          height: el.h,
          zIndex: el.z,
          dataJson: JSON.stringify(el.data),
        })),
        deletedElementIds,
      }),
    });
    return { ok: true };
  } catch (err) {
    console.error("saveNotebookContent failed", err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : "Could not save your changes." };
  }
}

const slotSchema = z.object({
  notebookId: z.uuid(),
  pageId: z.uuid(),
  key: z.string().regex(/^[A-Za-z0-9:_-]{1,40}$/),
  label: z.string().max(80).nullable(),
  hidden: z.boolean(),
  x: z.number().finite().min(-2000).max(2000),
  y: z.number().finite().min(-2000).max(2000),
});

/**
 * Records an edit to one printed area of a page's template (new text, removed from the page, or dragged
 * elsewhere). The .NET backend keeps it and returns the page's resulting edits. `notFound` is set when the
 * backend doesn't know the page yet, which happens when it was only just added and hasn't been saved.
 */
export async function updateTemplateSlot(
  input: z.input<typeof slotSchema>,
): Promise<{ ok: true; slots: Record<string, PageSlot> } | { ok: false; error: string; notFound?: boolean }> {
  await requireUser();

  const parsed = slotSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That change could not be read." };
  const { notebookId, pageId, key, label, hidden, x, y } = parsed.data;

  try {
    const res = await backendApi(`/api/notebooks/${notebookId}/pages/${pageId}/slots/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify({ label, hidden, offsetX: x, offsetY: y }),
    });
    const page = (await res.json()) as PageApiDto;
    return { ok: true, slots: fromApiSlots(page.slots) ?? {} };
  } catch (err) {
    console.error("updateTemplateSlot failed", err);
    if (err instanceof BackendApiError) return { ok: false, error: err.message, notFound: err.status === 404 };
    return { ok: false, error: "Could not save your change." };
  }
}

const uploadSchema = z.object({
  notebookId: z.uuid(),
  kind: z.enum(["image", "file"]),
  name: z.string().trim().min(1).max(255),
  contentType: z.string().max(255),
  size: z.number().int().positive(),
});

/**
 * Asks the .NET backend where to upload an image or file: it checks the type and size and that the
 * user may edit the notebook, and keys the file under the owner's prefix (even when an editor uploads)
 * so every key ties back to one notebook. The browser then PUTs straight to storage.
 */
export async function requestAssetUpload(
  input: z.input<typeof uploadSchema>,
): Promise<Result<{ key: string; url: string; contentType: string }>> {
  await requireUser();

  const parsed = uploadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That file can't be uploaded." };
  const { notebookId, kind, name, contentType, size } = parsed.data;

  try {
    const res = await backendApi(`/api/notebooks/${notebookId}/assets/upload`, {
      method: "POST",
      body: JSON.stringify({ kind, name, contentType, size }),
    });
    const ticket = (await res.json()) as UploadTicketApiDto;
    return { ok: true, ...ticket };
  } catch (err) {
    console.error("requestAssetUpload failed", err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : "Uploads are unavailable right now. Please try again." };
  }
}
