"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { requireUser } from "@/lib/auth/session";
import { moveDataToOwnBackend } from "@/lib/backend/move";
import * as service from "@/lib/backend/service";
import type { BackendStatus, MoveStatus } from "@/lib/backend/types";

type Result = { ok: true } | { ok: false; error: string };

const refresh = () => revalidatePath("/dashboard", "layout");

/** Just the move's progress: a database read, cheap enough to poll every second or two. */
export async function getMoveStatus(): Promise<MoveStatus | null> {
  const user = await requireUser();
  const row = await service.connectionOf(user.id);
  return row ? service.moveStatusOf(row) : null;
}

export async function getBackendStatus(): Promise<BackendStatus> {
  const user = await requireUser();
  return service.backendStatus(user.id);
}

export async function setupMyBackend(): Promise<Result> {
  const user = await requireUser();
  const result = await service.setupBackend(user.id);
  refresh();
  return result;
}

export async function enableBackendEmail(acceptedPolicy: boolean): Promise<Result> {
  const user = await requireUser();
  if (acceptedPolicy !== true) return { ok: false, error: "Please read and accept the email policy first." };
  return service.enableEmail(user.id);
}

const browserbaseSchema = z.object({
  apiKey: z.string().trim().min(10, "Paste your Browserbase API key.").max(200),
  projectId: z.string().trim().max(100).optional(),
});

export async function saveBrowserbase(input: { apiKey: string; projectId?: string }): Promise<Result> {
  const user = await requireUser();
  const parsed = browserbaseSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the key." };
  return service.saveBrowserbaseKey(user.id, parsed.data.apiKey, parsed.data.projectId || null);
}

export async function removeBrowserbase(): Promise<Result> {
  const user = await requireUser();
  return service.saveBrowserbaseKey(user.id, null, null);
}

/**
 * Starts moving the user's notebooks, files and tasks to their own backend.
 * Runs after the response; the dialog follows progress through `getBackendStatus`.
 */
export async function moveMyData(): Promise<Result> {
  const user = await requireUser();
  const row = await service.connectionOf(user.id);
  if (!row?.projectId) return { ok: false, error: "Set up your backend first." };
  after(async () => {
    await moveDataToOwnBackend(user.id);
    refresh();
  });
  return { ok: true };
}

/**
 * Disconnects the user's backend. When their data lives there, they must
 * confirm they understand it all leaves this app (and say they took a backup).
 */
export async function disconnectBackend(confirmation?: { backedUp: boolean; typed: string }): Promise<Result> {
  const user = await requireUser();
  const row = await service.connectionOf(user.id);
  if (row?.dataStatus === "moving") return { ok: false, error: "Wait for your notebooks to finish moving first." };
  if (row?.dataStatus === "own" && (!confirmation?.backedUp || confirmation.typed.trim().toLowerCase() !== "disconnect")) {
    return { ok: false, error: "Confirm you took a backup and type DISCONNECT." };
  }
  await service.disconnect(user.id);
  refresh();
  return { ok: true };
}
