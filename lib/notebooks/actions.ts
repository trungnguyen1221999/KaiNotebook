"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { notebooks } from "@/db";
import { requireUser } from "@/lib/auth/session";
import type { LimitKind } from "@/lib/billing/plans";
import { LimitError } from "@/lib/billing/service";
import { DataMovingError, storeFor, unregisterNotebook } from "@/lib/data/store";
import { COVER_KEYS, COVER_UPLOAD, isCoverUploadType, type NotebookCover } from "@/lib/notebooks/covers";
import { insertNotebook } from "@/lib/notebooks/persist";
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

/** The user's message for a failed write: the data-moving notice, or `fallback`. */
const failure = (err: unknown, fallback: string) => (err instanceof DataMovingError ? err.message : fallback);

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
    return { ok: false, error: failure(err, "Uploads are unavailable right now. Please try again.") };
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
): Promise<{ ok: true; id: string } | { ok: false; error: string; limit?: LimitKind }> {
  const user = await requireUser();

  const parsed = createNotebookSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the notebook details." };
  }
  const { title, cover, template } = parsed.data;
  const coverImageKey = parsed.data.coverImageKey || null;

  let store: Awaited<ReturnType<typeof storeFor>>;
  try {
    store = await storeFor(user.id, "write");
  } catch (err) {
    console.error("createNotebook: no store", err);
    return { ok: false, error: failure(err, "Could not create the notebook. Please try again.") };
  }

  if (coverImageKey) {
    // Only accept keys this server issued to this user, and confirm the upload landed intact.
    const pattern = new RegExp(`^${coverPrefix(user.id)}[0-9a-f-]{36}\\.(jpg|png|webp|avif)$`);
    if (!pattern.test(coverImageKey)) {
      return { ok: false, error: "That cover image is not valid. Please upload it again." };
    }
    try {
      const object = await headObject(store.bucket(), coverImageKey);
      if (!object) {
        return { ok: false, error: "The cover image did not finish uploading. Please try again." };
      }
      if (object.size > COVER_UPLOAD.maxBytes || !isCoverUploadType(object.contentType)) {
        await Promise.resolve()
      .then(() => deleteObject(store.bucket(), coverImageKey))
      .catch(() => {});
        return { ok: false, error: "Cover images must be a JPG, PNG, WebP or AVIF of 5 MB or less." };
      }
    } catch (err) {
      console.error("Could not verify cover upload", err);
      return { ok: false, error: "Could not verify the cover image. Please try again." };
    }
  }

  try {
    const row = await insertNotebook(store, {
      title,
      cover: cover as NotebookCover,
      coverImageKey,
      template: template as PageTemplate,
    });

    revalidatePath("/dashboard");
    return { ok: true, id: row.id };
  } catch (err) {
    if (err instanceof LimitError) return { ok: false, error: err.message, limit: err.kind };
    console.error("createNotebook failed", err);
    return { ok: false, error: "Could not create the notebook. Please try again." };
  }
}

const notebookId = z.uuid();

const titleSchema = createNotebookSchema.shape.title;

/** Renames one of the current user's notebooks. */
export async function renameNotebook(id: string, title: string): Promise<Result<{ title: string }>> {
  const user = await requireUser();

  const parsedId = notebookId.safeParse(id);
  const parsedTitle = titleSchema.safeParse(title);
  if (!parsedId.success) return { ok: false, error: "Notebook not found." };
  if (!parsedTitle.success) {
    return { ok: false, error: parsedTitle.error.issues[0]?.message ?? "Enter a valid name." };
  }

  try {
    const { db } = await storeFor(user.id, "write");
    const [row] = await db
      .update(notebooks)
      .set({ title: parsedTitle.data })
      .where(and(eq(notebooks.id, parsedId.data), eq(notebooks.userId, user.id)))
      .returning({ title: notebooks.title });
    if (!row) return { ok: false, error: "Notebook not found." };

    revalidatePath("/dashboard");
    return { ok: true, title: row.title };
  } catch (err) {
    console.error("renameNotebook failed", err);
    return { ok: false, error: failure(err, "Could not rename the notebook. Please try again.") };
  }
}

/** Deletes one of the current user's notebooks, and its custom cover image if it has one. */
export async function deleteNotebook(id: string): Promise<Result<object>> {
  const user = await requireUser();

  const parsedId = notebookId.safeParse(id);
  if (!parsedId.success) return { ok: false, error: "Notebook not found." };

  let coverImageKey: string | null;
  let store: Awaited<ReturnType<typeof storeFor>>;
  try {
    store = await storeFor(user.id, "write");
    const [row] = await store.db
      .delete(notebooks)
      .where(and(eq(notebooks.id, parsedId.data), eq(notebooks.userId, user.id)))
      .returning({ coverImageKey: notebooks.coverImageKey });
    if (!row) return { ok: false, error: "Notebook not found." };
    coverImageKey = row.coverImageKey;
    await unregisterNotebook(store, parsedId.data);
  } catch (err) {
    console.error("deleteNotebook failed", err);
    return { ok: false, error: failure(err, "Could not delete the notebook. Please try again.") };
  }

  // The notebook is gone either way; a leftover image is only wasted space, so don't fail on it.
  if (coverImageKey) {
    await Promise.resolve()
      .then(() => deleteObject(store.bucket(), coverImageKey))
      .catch((err) => console.error("Could not delete cover image", err));
  }

  revalidatePath("/dashboard");
  return { ok: true };
}
