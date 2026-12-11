"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth/session";
import { storeFor } from "@/lib/data/store";
import { COVER_KEYS, COVER_UPLOAD, isCoverUploadType, type NotebookCover } from "@/lib/notebooks/covers";
import { BackendApiError, backendApi, toApiCover, toApiTemplate, type NotebookApiDto } from "@/lib/notebooks/api";
import { TEMPLATE_KEYS, type PageTemplate } from "@/lib/notebooks/templates";
import { deleteObject, headObject, presignUpload } from "@/lib/storage/s3";

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

const coverPrefix = (userId: string) => `covers/${userId}/`;

/**
 * Step 1 of a custom cover: returns a presigned URL the browser PUTs the image to.
 * The file goes straight to CloudHike Storage, never through this server.
 */
export async function requestCoverUpload(input: {
  contentType: string;
  size: number;
}): Promise<Result<{ key: string; url: string }>> {
  const user = await requireUser();

  if (!isCoverUploadType(input.contentType)) {
    return { ok: false, error: "Use a JPG, PNG, WebP or AVIF image." };
  }
  if (!Number.isFinite(input.size) || input.size <= 0 || input.size > COVER_UPLOAD.maxBytes) {
    return { ok: false, error: "Cover images must be 5 MB or smaller." };
  }

  const key = `${coverPrefix(user.id)}${randomUUID()}.${EXTENSIONS[input.contentType]}`;
  try {
    const store = await storeFor(user.id, "write");
    const url = await presignUpload(store.bucket(), key, input.contentType);
    return { ok: true, key, url };
  } catch (err) {
    console.error("requestCoverUpload failed", err);
    return { ok: false, error: "Uploads are unavailable right now. Please try again." };
  }
}

const createNotebookSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give your notebook a name.")
    .max(80, "Names must be 80 characters or fewer."),
  cover: z.enum(COVER_KEYS as [string, ...string[]]),
  coverImageKey: z.string().max(200).nullish(),
  template: z.enum(TEMPLATE_KEYS as [string, ...string[]]),
});

export type CreateNotebookInput = z.input<typeof createNotebookSchema>;

/** Step 2: saves the notebook. A custom cover must already be uploaded via `requestCoverUpload`. */
export async function createNotebook(
  input: CreateNotebookInput,
): Promise<{ ok: true; id: string } | { ok: false; error: string; limit?: never }> {
  const user = await requireUser();

  const parsed = createNotebookSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the notebook details." };
  }
  const { title, cover, template } = parsed.data;
  const coverImageKey = parsed.data.coverImageKey || null;

  if (coverImageKey) {
    // Only accept keys this server issued to this user, and confirm the upload landed intact.
    // Cover uploads still go straight to the platform's storage bucket (lib/storage/s3.ts) —
    // the .NET backend doesn't manage file storage yet, only the notebooks table itself.
    const pattern = new RegExp(`^${coverPrefix(user.id)}[0-9a-f-]{36}\\.(jpg|png|webp|avif)$`);
    if (!pattern.test(coverImageKey)) {
      return { ok: false, error: "That cover image is not valid. Please upload it again." };
    }
    try {
      const bucket = (await storeFor(user.id)).bucket();
      const object = await headObject(bucket, coverImageKey);
      if (!object) {
        return { ok: false, error: "The cover image did not finish uploading. Please try again." };
      }
      if (object.size > COVER_UPLOAD.maxBytes || !isCoverUploadType(object.contentType)) {
        await Promise.resolve()
          .then(() => deleteObject(bucket, coverImageKey))
          .catch(() => {});
        return { ok: false, error: "Cover images must be a JPG, PNG, WebP or AVIF of 5 MB or less." };
      }
    } catch (err) {
      console.error("Could not verify cover upload", err);
      return { ok: false, error: "Could not verify the cover image. Please try again." };
    }
  }

  try {
    const res = await backendApi("/api/notebooks", {
      method: "POST",
      body: JSON.stringify({
        title,
        template: toApiTemplate(template as PageTemplate),
        coverPreset: toApiCover(cover as NotebookCover),
        coverImageKey,
      }),
    });
    const dto = (await res.json()) as NotebookApiDto;

    revalidatePath("/dashboard");
    return { ok: true, id: dto.id };
  } catch (err) {
    // NOTE: the backend doesn't enforce a per-plan notebook limit yet (billing hasn't
    // been migrated there), so `limit` is never set — the dialog's upgrade prompt is
    // effectively dormant until that happens.
    console.error("createNotebook failed", err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : "Could not create the notebook. Please try again." };
  }
}

const notebookId = z.uuid();

const titleSchema = createNotebookSchema.shape.title;

/** Renames one of the current user's notebooks. */
export async function renameNotebook(id: string, title: string): Promise<Result<{ title: string }>> {
  await requireUser();

  const parsedId = notebookId.safeParse(id);
  const parsedTitle = titleSchema.safeParse(title);
  if (!parsedId.success) return { ok: false, error: "Notebook not found." };
  if (!parsedTitle.success) {
    return { ok: false, error: parsedTitle.error.issues[0]?.message ?? "Enter a valid name." };
  }

  try {
    const res = await backendApi(`/api/notebooks/${parsedId.data}`, {
      method: "PATCH",
      body: JSON.stringify({ title: parsedTitle.data }),
    });
    const dto = (await res.json()) as NotebookApiDto;

    revalidatePath("/dashboard");
    return { ok: true, title: dto.title };
  } catch (err) {
    console.error("renameNotebook failed", err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : "Could not rename the notebook. Please try again." };
  }
}

/** Deletes one of the current user's notebooks, and its custom cover image if it has one. */
export async function deleteNotebook(id: string): Promise<Result<object>> {
  const user = await requireUser();

  const parsedId = notebookId.safeParse(id);
  if (!parsedId.success) return { ok: false, error: "Notebook not found." };

  let coverImageKey: string | null = null;
  try {
    // Fetched first since the delete endpoint doesn't echo back what it removed.
    const existing = await backendApi(`/api/notebooks/${parsedId.data}`);
    const { notebook } = (await existing.json()) as { notebook: NotebookApiDto };
    coverImageKey = notebook.cover.customImageKey;

    await backendApi(`/api/notebooks/${parsedId.data}`, { method: "DELETE" });
  } catch (err) {
    console.error("deleteNotebook failed", err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : "Could not delete the notebook. Please try again." };
  }

  // The notebook is gone either way; a leftover image is only wasted space, so don't fail on it.
  if (coverImageKey) {
    const bucket = (await storeFor(user.id)).bucket();
    await Promise.resolve()
      .then(() => deleteObject(bucket, coverImageKey))
      .catch((err) => console.error("Could not delete cover image", err));
  }

  revalidatePath("/dashboard");
  return { ok: true };
}
