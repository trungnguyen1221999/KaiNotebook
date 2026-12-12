"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth/session";
import { COVER_KEYS, type NotebookCover } from "@/lib/notebooks/covers";
import { BackendApiError, backendApi, toApiCover, toApiTemplate, type NotebookApiDto, type UploadTicketApiDto } from "@/lib/notebooks/api";
import { TEMPLATE_KEYS, type PageTemplate } from "@/lib/notebooks/templates";

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

/**
 * Step 1 of a custom cover: the .NET backend checks the file and returns a presigned URL
 * the browser PUTs the image to. The file goes straight to storage, never through this server.
 */
export async function requestCoverUpload(input: {
  contentType: string;
  size: number;
}): Promise<Result<{ key: string; url: string }>> {
  await requireUser();

  try {
    const res = await backendApi("/api/notebooks/cover-upload", {
      method: "POST",
      body: JSON.stringify({ contentType: input.contentType, size: Math.trunc(input.size) }),
    });
    const { key, url } = (await res.json()) as UploadTicketApiDto;
    return { ok: true, key, url };
  } catch (err) {
    console.error("requestCoverUpload failed", err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : "Uploads are unavailable right now. Please try again." };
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
  await requireUser();

  const parsed = createNotebookSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the notebook details." };
  }
  const { title, cover, template } = parsed.data;
  const coverImageKey = parsed.data.coverImageKey || null;

  // The backend checks that a custom cover was issued to this user and finished uploading.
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

/** Deletes one of the current user's notebooks. The backend also removes its cover and uploaded files. */
export async function deleteNotebook(id: string): Promise<Result<object>> {
  await requireUser();

  const parsedId = notebookId.safeParse(id);
  if (!parsedId.success) return { ok: false, error: "Notebook not found." };

  try {
    await backendApi(`/api/notebooks/${parsedId.data}`, { method: "DELETE" });
  } catch (err) {
    console.error("deleteNotebook failed", err);
    return { ok: false, error: err instanceof BackendApiError ? err.message : "Could not delete the notebook. Please try again." };
  }

  revalidatePath("/dashboard");
  return { ok: true };
}
