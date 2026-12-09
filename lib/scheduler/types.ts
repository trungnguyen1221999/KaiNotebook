import { z } from "zod";

import { cronProblem, cronToFrequency, frequencyToCron, isValidTimezone, type Frequency } from "@/lib/scheduler/cron";
import { TEMPLATE_KEYS } from "@/lib/notebooks/templates";

/**
 * Scheduled agent tasks as the client and server share them: the draft the
 * schedule form edits, summaries for lists, and the generative UI blocks the
 * dashboard agent puts in the chat.
 */

export const frequencySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("daily"), time: z.string().regex(/^\d{1,2}:\d{2}$/) }),
  z.object({ kind: z.literal("weekdays"), time: z.string().regex(/^\d{1,2}:\d{2}$/) }),
  z.object({ kind: z.literal("weekly"), days: z.array(z.number().int().min(0).max(6)).min(1).max(7), time: z.string().regex(/^\d{1,2}:\d{2}$/) }),
  z.object({ kind: z.literal("monthly"), day: z.number().int().min(1).max(28), time: z.string().regex(/^\d{1,2}:\d{2}$/) }),
  z.object({ kind: z.literal("hourly"), every: z.number().int().min(1).max(12), minute: z.number().int().min(0).max(59) }),
  z.object({ kind: z.literal("custom"), cron: z.string().max(100) }),
]) satisfies z.ZodType<Frequency>;

/**
 * Where a task's results go:
 * - `existing`: a new page in one of the user's notebooks, every run.
 * - `new`: a notebook created when the task is saved; each run adds a page to it.
 * - `per_run`: a fresh notebook for every run, titled with the run's date.
 */
export const destinationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("existing"), notebookId: z.uuid() }),
  z.object({ kind: z.literal("new"), title: z.string().trim().min(1, "Name the new notebook.").max(80) }),
  z.object({ kind: z.literal("per_run"), title: z.string().trim().min(1, "Name the notebooks.").max(60) }),
]);
export type Destination = z.infer<typeof destinationSchema>;

export const scheduleDraftSchema = z
  .object({
    name: z.string().trim().min(1, "Give the task a name.").max(100, "Keep the name under 100 characters."),
    instructions: z.string().trim().min(10, "Describe what the agent should do.").max(4000),
    frequency: frequencySchema,
    timezone: z.string().refine(isValidTimezone, "Pick a valid timezone."),
    destination: destinationSchema,
    template: z.enum(TEMPLATE_KEYS as [string, ...string[]]),
    useBrowser: z.boolean(),
    model: z.enum(["fast", "smart"]),
  })
  .superRefine((d, ctx) => {
    const problem = cronProblem(frequencyToCron(d.frequency));
    if (problem) ctx.addIssue({ code: "custom", path: ["frequency"], message: problem });
  });
export type ScheduleDraft = z.infer<typeof scheduleDraftSchema>;

export type NotebookOption = { id: string; title: string; emoji: string };

export type TaskStatus = "active" | "paused";
export type RunStatus = "queued" | "running" | "succeeded" | "failed";

export type TaskSummary = {
  id: string;
  name: string;
  instructions: string;
  cron: string;
  timezone: string;
  schedule: string;
  status: TaskStatus;
  destination: { kind: Destination["kind"]; notebookId: string | null; title: string | null; emoji: string | null };
  useBrowser: boolean;
  model: "fast" | "smart";
  template: string;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastStatus: RunStatus | null;
  lastError: string | null;
  createdAt: string;
};

export type RunStep = { label: string; url?: string; at: number };

export type RunSummary = {
  id: string;
  taskId: string;
  taskName: string;
  trigger: "schedule" | "manual";
  status: RunStatus;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  summary: string | null;
  error: string | null;
  notebookId: string | null;
  notebookTitle: string | null;
  pageId: string | null;
  changes: number;
  steps: RunStep[];
  createdAt: string;
};

/** Generative UI the dashboard agent shows in the chat. */
export type AgentUI =
  /** A schedule for the user to review, change and confirm. */
  | { kind: "schedule_form"; id: string; draft: ScheduleDraft; notebooks: NotebookOption[]; note?: string; taskId?: string }
  | { kind: "notebook"; id: string; notebook: { id: string; title: string; emoji: string; cover: string } }
  | { kind: "task"; id: string; task: TaskSummary; action?: "paused" | "resumed" | "started" }
  | { kind: "tasks"; id: string; tasks: TaskSummary[] }
  | { kind: "runs"; id: string; runs: RunSummary[] }
  | { kind: "confirm_delete"; id: string; task: TaskSummary }
  /** A follow-up question with quick replies. */
  | { kind: "question"; id: string; question: string; options: string[] };

/** What became of an interactive block; kept on the message and summarised for the agent. */
export type UIState =
  | { status: "open" }
  | { status: "confirmed"; task: TaskSummary }
  | { status: "cancelled" }
  | { status: "deleted" }
  | { status: "answered"; answer: string };

export type ChatUI = AgentUI & { state?: UIState };

/** A task as a draft, to prefill the edit form. */
export function taskToDraft(task: TaskSummary): ScheduleDraft {
  return {
    name: task.name,
    instructions: task.instructions,
    frequency: cronToFrequency(task.cron),
    timezone: task.timezone,
    destination:
      task.destination.kind === "per_run"
        ? { kind: "per_run", title: task.destination.title ?? task.name }
        : task.destination.notebookId
          ? { kind: "existing", notebookId: task.destination.notebookId }
          : { kind: "new", title: task.name },
    template: task.template,
    useBrowser: task.useBrowser,
    model: task.model,
  };
}

/** Where a run's results can be opened. */
export function runHref(run: Pick<RunSummary, "notebookId" | "pageId">): string | null {
  if (!run.notebookId) return null;
  return `/notebooks/${run.notebookId}${run.pageId ? `?page=${run.pageId}` : ""}`;
}

/** "2m 14s". */
export function formatDuration(ms: number | null): string {
  if (ms == null) return "";
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}
