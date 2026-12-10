import "server-only";

import { after } from "next/server";
import { and, count, desc, eq, gt, inArray, lt, or } from "drizzle-orm";

import { notebooks, scheduledTasks, taskRuns, type Db, type ScheduledTaskRow, type TaskRunRow } from "@/db";
import { storeFor, type Store } from "@/lib/data/store";
import { insertNotebook } from "@/lib/notebooks/persist";
import { isTemplate, type PageTemplate } from "@/lib/notebooks/templates";
import { describeCron, frequencyToCron, nextRuns } from "@/lib/scheduler/cron";
import {
  JobsError,
  createSchedule,
  deleteSchedule,
  getSchedule,
  schedulingProblem,
  startRun,
  updateSchedule,
  RUN_TIMEOUT_SECONDS,
} from "@/lib/scheduler/jobs";
import type { NotebookOption, RunStatus, RunSummary, ScheduleDraft, TaskSummary } from "@/lib/scheduler/types";

/**
 * Scheduled agent tasks for one user. Every function takes the acting user's
 * id and only touches that user's rows; callers (server actions, the dashboard
 * agent) establish who the user is.
 *
 * Tasks and runs live on the user's backend (lib/data/store.ts), and schedules
 * on that backend's Jobs service.
 */

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

/** A run still "running" this long after it started died without reporting back. */
const STALE_RUN_MS = (RUN_TIMEOUT_SECONDS + 120) * 1000;

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

function toTask(row: ScheduledTaskRow, notebook?: { title: string; emoji: string } | null): TaskSummary {
  const kind = row.output === "notebook" ? "per_run" : "existing";
  // Keep the shown "next run" fresh even if Jobs hasn't been asked lately.
  const next = row.enabled && row.jobsScheduleId ? (row.nextRunAt && row.nextRunAt > new Date() ? row.nextRunAt : nextRuns(row.cron, row.timezone, 1)[0] ?? null) : null;
  return {
    id: row.id,
    name: row.name,
    instructions: row.instructions,
    cron: row.cron,
    timezone: row.timezone,
    schedule: describeCron(row.cron),
    status: row.enabled ? "active" : "paused",
    destination: {
      kind,
      notebookId: kind === "existing" ? row.notebookId : null,
      title: kind === "existing" ? (notebook?.title ?? null) : row.notebookTitle,
      emoji: kind === "existing" ? (notebook?.emoji ?? null) : null,
    },
    useBrowser: row.useBrowser,
    model: row.model === "fast" ? "fast" : "smart",
    template: row.template,
    nextRunAt: next ? next.toISOString() : null,
    lastRunAt: row.lastRunAt?.toISOString() ?? null,
    // A run that died without reporting back shows as failed.
    lastStatus:
      (row.lastStatus === "running" || row.lastStatus === "queued") && row.lastRunAt && Date.now() - row.lastRunAt.getTime() > STALE_RUN_MS
        ? "failed"
        : ((row.lastStatus as RunStatus | null) ?? null),
    lastError: row.lastError,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listTasks(userId: string): Promise<TaskSummary[]> {
  const { db } = await storeFor(userId);
  const rows = await db
    .select({ task: scheduledTasks, title: notebooks.title, emoji: notebooks.emoji })
    .from(scheduledTasks)
    .leftJoin(notebooks, eq(notebooks.id, scheduledTasks.notebookId))
    .where(eq(scheduledTasks.userId, userId))
    .orderBy(desc(scheduledTasks.createdAt));
  return rows.map((r) => toTask(r.task, r.title ? { title: r.title, emoji: r.emoji ?? "📓" } : null));
}

export async function getTask(userId: string, id: string): Promise<TaskSummary | null> {
  if (!UUID.test(id)) return null;
  const { db } = await storeFor(userId);
  const [r] = await db
    .select({ task: scheduledTasks, title: notebooks.title, emoji: notebooks.emoji })
    .from(scheduledTasks)
    .leftJoin(notebooks, eq(notebooks.id, scheduledTasks.notebookId))
    .where(and(eq(scheduledTasks.id, id), eq(scheduledTasks.userId, userId)))
    .limit(1);
  return r ? toTask(r.task, r.title ? { title: r.title, emoji: r.emoji ?? "📓" } : null) : null;
}

function toRun(row: TaskRunRow, taskName: string, notebookTitle: string | null): RunSummary {
  const stale = (row.status === "running" || row.status === "queued") && Date.now() - (row.startedAt ?? row.createdAt).getTime() > STALE_RUN_MS;
  return {
    id: row.id,
    taskId: row.taskId,
    taskName,
    trigger: row.trigger === "manual" ? "manual" : "schedule",
    status: stale ? "failed" : (row.status as RunStatus),
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
    durationMs: row.durationMs,
    summary: row.summary,
    error: stale ? "The run stopped without reporting back (it may have timed out)." : row.error,
    notebookId: row.notebookId,
    notebookTitle,
    pageId: row.pageId,
    changes: row.changes,
    steps: row.steps ?? [],
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listRuns(userId: string, opts: { taskId?: string; limit?: number } = {}): Promise<RunSummary[]> {
  if (opts.taskId && !UUID.test(opts.taskId)) return [];
  const { db } = await storeFor(userId);
  const rows = await db
    .select({ run: taskRuns, taskName: scheduledTasks.name, notebookTitle: notebooks.title })
    .from(taskRuns)
    .innerJoin(scheduledTasks, eq(scheduledTasks.id, taskRuns.taskId))
    .leftJoin(notebooks, eq(notebooks.id, taskRuns.notebookId))
    .where(and(eq(taskRuns.userId, userId), opts.taskId ? eq(taskRuns.taskId, opts.taskId) : undefined))
    .orderBy(desc(taskRuns.createdAt))
    .limit(Math.min(200, opts.limit ?? 50));
  return rows.map((r) => toRun(r.run, r.taskName, r.notebookTitle));
}

export async function getRun(userId: string, id: string): Promise<RunSummary | null> {
  if (!UUID.test(id)) return null;
  const { db } = await storeFor(userId);
  const [r] = await db
    .select({ run: taskRuns, taskName: scheduledTasks.name, notebookTitle: notebooks.title })
    .from(taskRuns)
    .innerJoin(scheduledTasks, eq(scheduledTasks.id, taskRuns.taskId))
    .leftJoin(notebooks, eq(notebooks.id, taskRuns.notebookId))
    .where(and(eq(taskRuns.id, id), eq(taskRuns.userId, userId)))
    .limit(1);
  return r ? toRun(r.run, r.taskName, r.notebookTitle) : null;
}

export async function notebookOptions(userId: string): Promise<NotebookOption[]> {
  const { db } = await storeFor(userId);
  return db
    .select({ id: notebooks.id, title: notebooks.title, emoji: notebooks.emoji })
    .from(notebooks)
    .where(eq(notebooks.userId, userId))
    .orderBy(desc(notebooks.updatedAt))
    .limit(100);
}

/** Marks runs that died without reporting back as failed, so they stop showing as running. */
export async function failStaleRuns(userId: string) {
  const cutoff = new Date(Date.now() - STALE_RUN_MS);
  const { db } = await storeFor(userId);
  await db
    .update(taskRuns)
    .set({ status: "failed", error: "The run stopped without reporting back (it may have timed out).", finishedAt: new Date() })
    .where(
      and(
        eq(taskRuns.userId, userId),
        inArray(taskRuns.status, ["queued", "running"]),
        or(lt(taskRuns.startedAt, cutoff), and(eq(taskRuns.status, "queued"), lt(taskRuns.createdAt, cutoff))),
      ),
    );
}

/** Badge counts for the dashboard tabs. */
export async function dashboardCounts(userId: string) {
  const { db } = await storeFor(userId);
  const [[nb], [tasks], [running]] = await Promise.all([
    db.select({ n: count() }).from(notebooks).where(eq(notebooks.userId, userId)),
    db.select({ n: count() }).from(scheduledTasks).where(eq(scheduledTasks.userId, userId)),
    db
      .select({ n: count() })
      .from(taskRuns)
      .where(
        and(
          eq(taskRuns.userId, userId),
          inArray(taskRuns.status, ["queued", "running"]),
          // Ignore runs that died without reporting back.
          gt(taskRuns.createdAt, new Date(Date.now() - STALE_RUN_MS)),
        ),
      ),
  ]);
  return { notebooks: nb?.n ?? 0, tasks: tasks?.n ?? 0, running: running?.n ?? 0 };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* -------------------------------------------------------------------------- */
/* Writing                                                                    */
/* -------------------------------------------------------------------------- */

const jobsMessage = (err: unknown) =>
  err instanceof JobsError ? `CloudHike Jobs refused the schedule: ${err.message}` : "Could not reach CloudHike Jobs. Please try again.";

async function ownedRow(db: Db, userId: string, id: string) {
  if (!UUID.test(id)) return null;
  const [row] = await db
    .select()
    .from(scheduledTasks)
    .where(and(eq(scheduledTasks.id, id), eq(scheduledTasks.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** Saves a confirmed draft: makes its notebook if asked, then the CloudHike schedule. */
export async function createTask(userId: string, draft: ScheduleDraft): Promise<Result<{ task: TaskSummary }>> {
  const store = await storeFor(userId, "write");
  const { db, jobs } = store;
  const problem = schedulingProblem(jobs);

  const cron = frequencyToCron(draft.frequency);
  const template = (isTemplate(draft.template) ? draft.template : "blank") as PageTemplate;
  const dest = draft.destination;

  let notebookId: string | null = null;
  if (dest.kind === "existing") {
    const [nb] = await db
      .select({ id: notebooks.id })
      .from(notebooks)
      .where(and(eq(notebooks.id, dest.notebookId), eq(notebooks.userId, userId)))
      .limit(1);
    if (!nb) return { ok: false, error: "That notebook no longer exists. Pick another one." };
    notebookId = nb.id;
  } else if (dest.kind === "new") {
    notebookId = (await insertNotebook(store, { title: dest.title, template })).id;
  }

  const [row] = await db
    .insert(scheduledTasks)
    .values({
      userId,
      name: draft.name,
      instructions: draft.instructions,
      cron,
      timezone: draft.timezone,
      output: dest.kind === "per_run" ? "notebook" : "page",
      notebookId,
      notebookTitle: dest.kind === "per_run" ? dest.title : null,
      template,
      useBrowser: draft.useBrowser,
      model: draft.model,
    })
    .returning();

  if (problem) {
    // Saved without a CloudHike schedule (e.g. local development): "Run now" works; resuming or editing attaches it later.
    await db.update(scheduledTasks).set({ lastError: problem }).where(eq(scheduledTasks.id, row.id));
    return { ok: true, task: (await getTask(userId, row.id))! };
  }

  try {
    const schedule = await createSchedule(jobs!, { taskId: row.id, name: draft.name, cron, timezone: draft.timezone });
    await db
      .update(scheduledTasks)
      .set({ jobsScheduleId: schedule.id, nextRunAt: schedule.nextRunAt ? new Date(schedule.nextRunAt) : null })
      .where(eq(scheduledTasks.id, row.id));
  } catch (err) {
    console.error("createSchedule failed", err);
    // Without a schedule the task would never run: undo it rather than leave a dead row.
    await db.delete(scheduledTasks).where(eq(scheduledTasks.id, row.id));
    return { ok: false, error: jobsMessage(err) };
  }

  return { ok: true, task: (await getTask(userId, row.id))! };
}

/** Changes a task's details and schedule. The destination notebook can be switched to another existing one. */
export async function updateTask(userId: string, id: string, draft: ScheduleDraft): Promise<Result<{ task: TaskSummary }>> {
  const store = await storeFor(userId, "write");
  const { db, jobs } = store;
  const row = await ownedRow(db, userId, id);
  if (!row) return { ok: false, error: "Task not found." };
  const problem = schedulingProblem(jobs);

  const cron = frequencyToCron(draft.frequency);
  const dest = draft.destination;
  let notebookId = row.notebookId;
  if (dest.kind === "existing") {
    const [nb] = await db
      .select({ id: notebooks.id })
      .from(notebooks)
      .where(and(eq(notebooks.id, dest.notebookId), eq(notebooks.userId, userId)))
      .limit(1);
    if (!nb) return { ok: false, error: "That notebook no longer exists. Pick another one." };
    notebookId = nb.id;
  } else if (dest.kind === "new") {
    notebookId = (await insertNotebook(store, { title: dest.title, template: draft.template as PageTemplate })).id;
  }

  try {
    if (row.jobsScheduleId && jobs) {
      const s = await updateSchedule(jobs, row.jobsScheduleId, { name: draft.name.slice(0, 100), cron, timezone: draft.timezone });
      row.nextRunAt = s.nextRunAt ? new Date(s.nextRunAt) : null;
    } else if (!problem && jobs) {
      const s = await createSchedule(jobs, { taskId: row.id, name: draft.name, cron, timezone: draft.timezone, enabled: row.enabled });
      row.jobsScheduleId = s.id;
      row.nextRunAt = s.nextRunAt ? new Date(s.nextRunAt) : null;
    }
  } catch (err) {
    console.error("updateSchedule failed", err);
    return { ok: false, error: jobsMessage(err) };
  }

  await db
    .update(scheduledTasks)
    .set({
      name: draft.name,
      instructions: draft.instructions,
      cron,
      timezone: draft.timezone,
      output: dest.kind === "per_run" ? "notebook" : "page",
      notebookId,
      notebookTitle: dest.kind === "per_run" ? dest.title : null,
      template: draft.template,
      useBrowser: draft.useBrowser,
      model: draft.model,
      jobsScheduleId: row.jobsScheduleId,
      nextRunAt: row.nextRunAt,
      lastError: row.jobsScheduleId ? null : problem,
    })
    .where(eq(scheduledTasks.id, id));
  return { ok: true, task: (await getTask(userId, id))! };
}

/** Pauses or resumes a task's schedule. */
export async function setTaskEnabled(userId: string, id: string, enabled: boolean): Promise<Result<{ task: TaskSummary }>> {
  const { db, jobs } = await storeFor(userId, "write");
  const row = await ownedRow(db, userId, id);
  if (!row) return { ok: false, error: "Task not found." };
  let nextRunAt: Date | null = null;
  try {
    if (row.jobsScheduleId && jobs) {
      const s = await updateSchedule(jobs, row.jobsScheduleId, { enabled });
      nextRunAt = enabled && s.nextRunAt ? new Date(s.nextRunAt) : null;
    } else if (enabled && jobs && !schedulingProblem(jobs)) {
      const s = await createSchedule(jobs, { taskId: row.id, name: row.name, cron: row.cron, timezone: row.timezone });
      row.jobsScheduleId = s.id;
      nextRunAt = s.nextRunAt ? new Date(s.nextRunAt) : null;
    }
  } catch (err) {
    console.error("setTaskEnabled failed", err);
    return { ok: false, error: jobsMessage(err) };
  }
  await db
    .update(scheduledTasks)
    .set({ enabled, nextRunAt, jobsScheduleId: row.jobsScheduleId, ...(enabled ? { lastError: row.jobsScheduleId ? null : schedulingProblem(jobs) } : {}) })
    .where(eq(scheduledTasks.id, id));
  return { ok: true, task: (await getTask(userId, id))! };
}

/** Deletes a task and its CloudHike schedule. Its history goes with it; notebooks it wrote stay. */
export async function deleteTask(userId: string, id: string): Promise<Result<object>> {
  const { db, jobs } = await storeFor(userId, "write");
  const row = await ownedRow(db, userId, id);
  if (!row) return { ok: false, error: "Task not found." };
  if (row.jobsScheduleId && jobs) {
    try {
      await deleteSchedule(jobs, row.jobsScheduleId);
    } catch (err) {
      console.error("deleteSchedule failed", err);
      return { ok: false, error: jobsMessage(err) };
    }
  }
  await db.delete(scheduledTasks).where(eq(scheduledTasks.id, id));
  return { ok: true };
}

/**
 * Runs a task once, now. Through CloudHike Jobs when the app is publicly
 * reachable; otherwise (local development) in the background of this server.
 */
export async function runTaskNow(userId: string, id: string): Promise<Result<{ runId: string; task: TaskSummary }>> {
  const { db, jobs } = await storeFor(userId, "write");
  const row = await ownedRow(db, userId, id);
  if (!row) return { ok: false, error: "Task not found." };

  await failStaleRuns(userId);
  const [busy] = await db
    .select({ id: taskRuns.id })
    .from(taskRuns)
    .where(and(eq(taskRuns.taskId, id), inArray(taskRuns.status, ["queued", "running"])))
    .limit(1);
  if (busy) return { ok: false, error: "This task is already running. Wait for it to finish." };

  const [run] = await db.insert(taskRuns).values({ taskId: id, userId, trigger: "manual", status: "queued" }).returning({ id: taskRuns.id });

  if (jobs && !schedulingProblem(jobs)) {
    try {
      const jobsRun = await startRun(jobs, { taskId: id, runId: run.id });
      await db.update(taskRuns).set({ jobsRunId: jobsRun.id }).where(eq(taskRuns.id, run.id));
    } catch (err) {
      console.error("startRun failed", err);
      await db.update(taskRuns).set({ status: "failed", error: jobsMessage(err), finishedAt: new Date() }).where(eq(taskRuns.id, run.id));
      return { ok: false, error: jobsMessage(err) };
    }
  } else {
    // No public URL for Jobs to call (local development): run it here, after the response.
    after(async () => {
      const { executeTaskRun } = await import("@/lib/scheduler/execute");
      await executeTaskRun({ ownerId: userId, taskId: id, runId: run.id, trigger: "manual" }).catch((err) => console.error("Local run failed", err));
    });
  }
  return { ok: true, runId: run.id, task: (await getTask(userId, id))! };
}

/** Refreshes `nextRunAt` / `lastError` from CloudHike after a run. Best effort. */
export async function syncFromJobs(store: Store, row: Pick<ScheduledTaskRow, "id" | "jobsScheduleId" | "enabled">) {
  if (!row.jobsScheduleId || !store.jobs) return;
  try {
    const s = await getSchedule(store.jobs, row.jobsScheduleId);
    await store.db
      .update(scheduledTasks)
      .set({ nextRunAt: row.enabled && s.nextRunAt ? new Date(s.nextRunAt) : null, lastError: s.lastError ?? null })
      .where(eq(scheduledTasks.id, row.id));
  } catch {
    // Shown values fall back to the local cron preview.
  }
}

/** Why this user's schedules can't run (no Jobs on their backend, no public URL), or null. */
export async function schedulingProblemFor(userId: string): Promise<string | null> {
  return schedulingProblem((await storeFor(userId)).jobs);
}
