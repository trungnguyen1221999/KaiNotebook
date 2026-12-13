"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth/session";
import { frequencyToCron } from "@/lib/scheduler/cron";
import * as service from "@/lib/scheduler/service";
import { scheduleDraftSchema, type RunSummary, type ScheduleDraft, type TaskSummary } from "@/lib/scheduler/types";

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

const id = z.uuid();

const refresh = () => revalidatePath("/dashboard", "layout");

function parseDraft(draft: ScheduleDraft): Result<{ draft: ScheduleDraft }> {
  const parsed = scheduleDraftSchema.safeParse(draft);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the schedule details." };
  return { ok: true, draft: parsed.data };
}

/** Runs a backend call, turning an unreachable backend into a message instead of an error page. */
async function guarded<T extends { ok: boolean }>(what: string, fallback: string, call: () => Promise<T>): Promise<T | { ok: false; error: string }> {
  try {
    const result = await call();
    if (result.ok) refresh();
    return result;
  } catch (err) {
    console.error(`${what} failed`, err);
    return { ok: false, error: fallback };
  }
}

export async function createScheduledTask(draft: ScheduleDraft): Promise<Result<{ task: TaskSummary }>> {
  await requireUser();
  const parsed = parseDraft(draft);
  if (!parsed.ok) return parsed;
  return guarded("createScheduledTask", "Could not save the schedule. Please try again.", () =>
    service.createTask(parsed.draft, frequencyToCron(parsed.draft.frequency)),
  );
}

export async function updateScheduledTask(taskId: string, draft: ScheduleDraft): Promise<Result<{ task: TaskSummary }>> {
  await requireUser();
  if (!id.safeParse(taskId).success) return { ok: false, error: "Task not found." };
  const parsed = parseDraft(draft);
  if (!parsed.ok) return parsed;
  return guarded("updateScheduledTask", "Could not save the changes. Please try again.", () =>
    service.updateTask(taskId, parsed.draft, frequencyToCron(parsed.draft.frequency)),
  );
}

export async function setScheduledTaskEnabled(taskId: string, enabled: boolean): Promise<Result<{ task: TaskSummary }>> {
  await requireUser();
  if (!id.safeParse(taskId).success) return { ok: false, error: "Task not found." };
  return guarded("setScheduledTaskEnabled", "Could not update the task. Please try again.", () => service.setTaskEnabled(taskId, enabled));
}

export async function deleteScheduledTask(taskId: string): Promise<Result<object>> {
  await requireUser();
  if (!id.safeParse(taskId).success) return { ok: false, error: "Task not found." };
  return guarded("deleteScheduledTask", "Could not delete the task. Please try again.", () => service.deleteTask(taskId));
}

export async function runScheduledTaskNow(taskId: string, countAsNextRun = false): Promise<Result<{ runId: string; task: TaskSummary }>> {
  await requireUser();
  if (!id.safeParse(taskId).success) return { ok: false, error: "Task not found." };
  return guarded("runScheduledTaskNow", "Could not start the run. Please try again.", () => service.runTaskNow(taskId, countAsNextRun));
}

/** Fresh state of one run, for following a run live. */
export async function getTaskRun(runId: string): Promise<RunSummary | null> {
  await requireUser();
  if (!id.safeParse(runId).success) return null;
  return service.getRun(runId);
}
