"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";

import type { User } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { DataMovingError } from "@/lib/data/store";
import { canEdit, notebookAccess } from "@/lib/notebooks/access";
import { IMAGE_TYPES, UPLOAD_LIMITS, saveSchema, type SaveInput } from "@/lib/notebooks/elements";
import { writeNotebookChanges } from "@/lib/notebooks/persist";
import { presignUpload } from "@/lib/storage/s3";

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

/** The notebook's owner and store when `user` may edit it (its owner or an editor), else null. */
async function editableBy(user: User, notebookId: string) {
  const access = await notebookAccess(user, notebookId, "write");
  return access && canEdit(access.role) ? { ownerId: access.row.userId, store: access.store } : null;
}

/**
 * Applies a batch of workspace changes: the page order (when it changed),
 * deleted pages, and changed or deleted elements. Runs in one transaction so a
 * reload never sees half a save.
 */
export async function saveNotebookContent(input: SaveInput): Promise<Result<object>> {
  const user = await requireUser();

  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Some changes could not be read. Reload and try again." };
  const { notebookId } = parsed.data;

  try {
    const editable = await editableBy(user, notebookId);
    if (!editable) return { ok: false, error: "You don't have permission to edit this notebook." };

    await writeNotebookChanges(editable.store, parsed.data);

    return { ok: true };
  } catch (err) {
    if (err instanceof DataMovingError) return { ok: false, error: err.message };
    console.error("saveNotebookContent failed", err);
    return { ok: false, error: "Could not save your changes." };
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
 * Where a notebook's uploads live: under the owner's prefix, even when an
 * editor uploads, so the asset route can tie every key to one notebook.
 */
export async function requestAssetUpload(
  input: z.input<typeof uploadSchema>,
): Promise<Result<{ key: string; url: string; contentType: string }>> {
  const user = await requireUser();

  const parsed = uploadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That file can't be uploaded." };
  const { notebookId, kind, name, size } = parsed.data;
  const contentType = parsed.data.contentType || "application/octet-stream";

  if (kind === "image") {
    if (!(IMAGE_TYPES as readonly string[]).includes(contentType)) {
      return { ok: false, error: "Use a PNG, JPG, GIF, WebP or AVIF image." };
    }
    if (size > UPLOAD_LIMITS.imageBytes) return { ok: false, error: "Images must be 10 MB or smaller." };
  } else if (size > UPLOAD_LIMITS.fileBytes) {
    return { ok: false, error: "Files must be 25 MB or smaller." };
  }

  let editable: Awaited<ReturnType<typeof editableBy>>;
  try {
    editable = await editableBy(user, notebookId);
  } catch (err) {
    return { ok: false, error: err instanceof DataMovingError ? err.message : "Uploads are unavailable right now. Please try again." };
  }
  if (!editable) return { ok: false, error: "You don't have permission to edit this notebook." };
  const { ownerId, store } = editable;

  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10) : "";
  const key = `notebooks/${ownerId}/${notebookId}/${randomUUID()}${ext ? `.${ext}` : ""}`;
  try {
    const url = await presignUpload(store.bucket(), key, contentType);
    return { ok: true, key, url, contentType };
  } catch (err) {
    console.error("requestAssetUpload failed", err);
    return { ok: false, error: "Uploads are unavailable right now. Please try again." };
  }
}
