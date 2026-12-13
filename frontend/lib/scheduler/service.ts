import "server-only";

import { backendApi, backendApiOrNull, fromApiTemplate, toApiTemplate, type NotebookApiDto } from "@/lib/notebooks/api";
import { describeCron } from "@/lib/scheduler/cron";
import type { Destination, NotebookOption, RunStatus, RunStep, RunSummary, ScheduleDraft, TaskSummary } from "@/lib/scheduler/types";

/**
 * Scheduled agent tasks, owned by the .NET backend (`/api/tasks`): it stores them, decides when they are due, runs the
 * agent and writes the result into a notebook. This is only the client the pages and server actions call, so it turns
 * the backend's shapes into the ones the UI uses. Every call acts as the signed-in user.
 */

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

type TaskApiDto = {
  id: string;
  name: string;
  instructions: string;
  cron: string;
  timeZone: string;
  status: "active" | "paused";
  destination: { kind: "Existing" | "New" | "PerRun"; notebookId: string | null; title: string | null; emoji: string | null };
  template: string;
  notifyByEmail: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
  createdAt: string;
};

type RunApiDto = {
  id: string;
  taskId: string;
  taskName: string;
  trigger: string;
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  summary: string | null;
  error: string | null;
  notebookId: string | null;
  notebookTitle: string | null;
  pageId: string | null;
  changes: number;
  steps: { label: string; url: string | null; at: number }[];
  createdAt: string;
};

const runStatus = (value: string | null): RunStatus | null => {
  const key = value?.toLowerCase();
  return key === "queued" || key === "running" || key === "succeeded" || key === "failed" ? key : null;
};

const toTask = (t: TaskApiDto): TaskSummary => ({
  id: t.id,
  name: t.name,
  instructions: t.instructions,
  cron: t.cron,
  timezone: t.timeZone,
  schedule: describeCron(t.cron),
  status: t.status,
  destination: {
    kind: t.destination.kind === "PerRun" ? "per_run" : "existing",
    notebookId: t.destination.notebookId,
    title: t.destination.title,
    emoji: t.destination.emoji,
  },
  template: fromApiTemplate(t.template),
  notifyByEmail: t.notifyByEmail,
  nextRunAt: t.nextRunAt,
  lastRunAt: t.lastRunAt,
  lastStatus: runStatus(t.lastStatus),
  lastError: t.lastError,
  createdAt: t.createdAt,
});

const toRun = (r: RunApiDto): RunSummary => ({
  id: r.id,
  taskId: r.taskId,
  taskName: r.taskName,
  trigger: r.trigger.toLowerCase() === "manual" ? "manual" : "schedule",
  status: runStatus(r.status) ?? "failed",
  startedAt: r.startedAt,
  finishedAt: r.finishedAt,
  durationMs: r.durationMs,
  summary: r.summary,
  error: r.error,
  notebookId: r.notebookId,
  notebookTitle: r.notebookTitle,
  pageId: r.pageId,
  changes: r.changes,
  steps: r.steps.map((s): RunStep => ({ label: s.label, at: s.at, ...(s.url ? { url: s.url } : {}) })),
  createdAt: r.createdAt,
});

const KINDS: Record<Destination["kind"], string> = { existing: "Existing", new: "New", per_run: "PerRun" };

/** The body the backend takes for a task: the form's draft, with the enums named the way the backend names them. */
function toApiDraft(draft: ScheduleDraft, cron: string) {
  const d = draft.destination;
  return {
    name: draft.name,
    instructions: draft.instructions,
    cron,
    timeZone: draft.timezone,
    destination: {
      kind: KINDS[d.kind],
      notebookId: d.kind === "existing" ? d.notebookId : null,
      title: d.kind === "existing" ? null : d.title,
    },
    template: toApiTemplate(draft.template as never),
    notifyByEmail: draft.notifyByEmail,
  };
}

/** Runs a backend call whose failures (a refused schedule, a missing task) carry a message meant for the user. */
async function attempt<T>(call: () => Promise<T>): Promise<Result<{ value: T }>> {
  try {
    return { ok: true, value: await call() };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Something went wrong. Please try again." };
  }
}

export async function listTasks(): Promise<TaskSummary[]> {
  const res = await backendApi("/api/tasks");
  return ((await res.json()) as TaskApiDto[]).map(toTask);
}

export async function getTask(id: string): Promise<TaskSummary | null> {
  const res = await backendApiOrNull(`/api/tasks/${id}`);
  return res ? toTask((await res.json()) as TaskApiDto) : null;
}

export async function listRuns(opts: { taskId?: string; limit?: number } = {}): Promise<RunSummary[]> {
  const query = new URLSearchParams();
  if (opts.taskId) query.set("taskId", opts.taskId);
  if (opts.limit) query.set("limit", String(opts.limit));
  const res = await backendApi(`/api/tasks/runs${query.size ? `?${query}` : ""}`);
  return ((await res.json()) as RunApiDto[]).map(toRun);
}

export async function getRun(id: string): Promise<RunSummary | null> {
  const res = await backendApiOrNull(`/api/tasks/runs/${id}`);
  return res ? toRun((await res.json()) as RunApiDto) : null;
}

/** The notebooks a task can write to. */
export async function notebookOptions(): Promise<NotebookOption[]> {
  const res = await backendApi("/api/notebooks");
  return ((await res.json()) as NotebookApiDto[]).slice(0, 100).map((n) => ({ id: n.id, title: n.title, emoji: n.emoji }));
}

/** Badge counts for the dashboard tabs. */
export async function dashboardCounts() {
  const [notebooks, tasks, runs] = await Promise.all([notebookOptions(), listTasks(), listRuns({ limit: 50 })]);
  return {
    notebooks: notebooks.length,
    tasks: tasks.length,
    running: runs.filter((r) => r.status === "queued" || r.status === "running").length,
  };
}

export async function createTask(draft: ScheduleDraft, cron: string): Promise<Result<{ task: TaskSummary }>> {
  const result = await attempt(async () => {
    const res = await backendApi("/api/tasks", { method: "POST", body: JSON.stringify(toApiDraft(draft, cron)) });
    return toTask((await res.json()) as TaskApiDto);
  });
  return result.ok ? { ok: true, task: result.value } : result;
}

export async function updateTask(id: string, draft: ScheduleDraft, cron: string): Promise<Result<{ task: TaskSummary }>> {
  const result = await attempt(async () => {
    const res = await backendApi(`/api/tasks/${id}`, { method: "PUT", body: JSON.stringify(toApiDraft(draft, cron)) });
    return toTask((await res.json()) as TaskApiDto);
  });
  return result.ok ? { ok: true, task: result.value } : result;
}

export async function setTaskEnabled(id: string, enabled: boolean): Promise<Result<{ task: TaskSummary }>> {
  const result = await attempt(async () => {
    const res = await backendApi(`/api/tasks/${id}/enabled`, { method: "PATCH", body: JSON.stringify({ enabled }) });
    return toTask((await res.json()) as TaskApiDto);
  });
  return result.ok ? { ok: true, task: result.value } : result;
}

export async function deleteTask(id: string): Promise<Result<object>> {
  const result = await attempt(() => backendApi(`/api/tasks/${id}`, { method: "DELETE" }));
  return result.ok ? { ok: true } : result;
}

/** Queues one run; the backend's scheduler starts it within about half a minute. With `countAsNextRun` it replaces the next scheduled run. */
export async function runTaskNow(id: string, countAsNextRun = false): Promise<Result<{ runId: string; task: TaskSummary }>> {
  const result = await attempt(async () => {
    const res = await backendApi(`/api/tasks/${id}/run`, { method: "POST", body: JSON.stringify({ countAsNextRun }) });
    return ((await res.json()) as RunApiDto).id;
  });
  if (!result.ok) return result;
  const task = await getTask(id);
  return task ? { ok: true, runId: result.value, task } : { ok: false, error: "Task not found." };
}
