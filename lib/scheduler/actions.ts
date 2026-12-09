"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth/session";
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

export async function createScheduledTask(draft: ScheduleDraft): Promise<Result<{ task: TaskSummary }>> {
  const user = await requireUser();
  const parsed = parseDraft(draft);
  if (!parsed.ok) return parsed;
  try {
    const result = await service.createTask(user.id, parsed.draft);
    refresh();
    return result;
  } catch (err) {
    console.error("createScheduledTask failed", err);
    return { ok: false, error: "Could not save the schedule. Please try again." };
  }
}

export async function updateScheduledTask(taskId: string, draft: ScheduleDraft): Promise<Result<{ task: TaskSummary }>> {
  const user = await requireUser();
  if (!id.safeParse(taskId).success) return { ok: false, error: "Task not found." };
  const parsed = parseDraft(draft);
  if (!parsed.ok) return parsed;
  try {
    const result = await service.updateTask(user.id, taskId, parsed.draft);
    refresh();
    return result;
  } catch (err) {
    console.error("updateScheduledTask failed", err);
    return { ok: false, error: "Could not save the changes. Please try again." };
  }
}

export async function setScheduledTaskEnabled(taskId: string, enabled: boolean): Promise<Result<{ task: TaskSummary }>> {
  const user = await requireUser();
  if (!id.safeParse(taskId).success) return { ok: false, error: "Task not found." };
  try {
    const result = await service.setTaskEnabled(user.id, taskId, enabled);
    refresh();
    return result;
  } catch (err) {
    console.error("setScheduledTaskEnabled failed", err);
    return { ok: false, error: "Could not update the task. Please try again." };
  }
}

export async function deleteScheduledTask(taskId: string): Promise<Result<object>> {
  const user = await requireUser();
  if (!id.safeParse(taskId).success) return { ok: false, error: "Task not found." };
  try {
    const result = await service.deleteTask(user.id, taskId);
    refresh();
    return result;
  } catch (err) {
    console.error("deleteScheduledTask failed", err);
    return { ok: false, error: "Could not delete the task. Please try again." };
  }
}

export async function runScheduledTaskNow(taskId: string): Promise<Result<{ runId: string; task: TaskSummary }>> {
  const user = await requireUser();
  if (!id.safeParse(taskId).success) return { ok: false, error: "Task not found." };
  try {
    const result = await service.runTaskNow(user.id, taskId);
    refresh();
    return result;
  } catch (err) {
    console.error("runScheduledTaskNow failed", err);
    return { ok: false, error: "Could not start the run. Please try again." };
  }
}

/** Fresh state of one run, for following a run live. */
export async function getTaskRun(runId: string): Promise<RunSummary | null> {
  const user = await requireUser();
  if (!id.safeParse(runId).success) return null;
  return service.getRun(user.id, runId);
}
