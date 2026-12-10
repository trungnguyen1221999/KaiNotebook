import "server-only";

import { and, eq } from "drizzle-orm";

import { applyAgentOps, authoredToOps } from "@/components/workspace/agent/apply-ops";
import { buildPageContext } from "@/components/workspace/agent/page-context";
import { markdownToPieces } from "@/components/workspace/element-factory";
import { db as platformDb, notebooks, scheduledTasks, taskRuns, users, type ScheduledTaskRow, type TaskRunStep } from "@/db";
import { platformStore, storeFor, type Store } from "@/lib/data/store";
import { agentErrorMessage } from "@/lib/agent/loop";
import { runNotebookAgent } from "@/lib/agent/notebook-agent";
import type { AgentEvent, AgentOp } from "@/lib/agent/protocol";
import { aiClientFor } from "@/lib/agent/provider";
import { reserveAiUse } from "@/lib/billing/service";
import { notifyTaskFailure } from "@/lib/settings/notify";
import { saveSchema, type NotebookDoc } from "@/lib/notebooks/elements";
import { insertNotebook, writeNotebookChanges } from "@/lib/notebooks/persist";
import { getNotebookContent } from "@/lib/notebooks/queries";
import { isTemplate, type PageTemplate } from "@/lib/notebooks/templates";
import { describeCron, formatInZone } from "@/lib/scheduler/cron";
import { RUN_TIMEOUT_SECONDS } from "@/lib/scheduler/jobs";
import { syncFromJobs } from "@/lib/scheduler/service";

/**
 * Executes one run of a scheduled task with nobody watching: the notebook
 * agent (all notebook tools, drawing and the cloud browser) writes onto a new
 * page, and the result is laid out and saved here on the server, the way the
 * workspace would apply it in the browser.
 */

/** The agent must start its final answer by then, leaving time to lay out and save. */
const AGENT_BUDGET_MS = (RUN_TIMEOUT_SECONDS - 75) * 1000;
/** Hard stop for the model call. */
const ABORT_AFTER_MS = (RUN_TIMEOUT_SECONDS - 25) * 1000;
const STEP_FLUSH_MS = 3_000;
const MAX_STEPS = 80;

export type ExecuteInput = {
  /** The task's owner when its backend is their own (runs carry `?owner=`); otherwise the platform holds it. */
  ownerId?: string;
  taskId: string;
  /** A queued "Run now" row to fill; scheduled runs make their own. */
  runId?: string;
  /** The CloudHike run id (`x-cloudhike-run-id`), so a redelivered run is handled once. */
  jobsRunId?: string;
  trigger: "schedule" | "manual";
};

export type ExecuteResult =
  | { status: "skipped"; reason: string }
  | { status: "succeeded" | "failed"; runId: string; summary?: string; error?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function claimRun({ db }: Store, task: ScheduledTaskRow, input: ExecuteInput): Promise<string | null> {
  const startedAt = new Date();
  if (input.runId) {
    // A queued "Run now": only the first delivery may start it.
    const [row] = await db
      .update(taskRuns)
      .set({ status: "running", startedAt, ...(input.jobsRunId ? { jobsRunId: input.jobsRunId } : {}) })
      .where(and(eq(taskRuns.id, input.runId), eq(taskRuns.taskId, task.id), eq(taskRuns.status, "queued")))
      .returning({ id: taskRuns.id });
    return row?.id ?? null;
  }
  const [row] = await db
    .insert(taskRuns)
    .values({ taskId: task.id, userId: task.userId, jobsRunId: input.jobsRunId ?? null, trigger: input.trigger, status: "running", startedAt })
    .onConflictDoNothing({ target: taskRuns.jobsRunId })
    .returning({ id: taskRuns.id });
  return row?.id ?? null;
}

/** The notebook and the empty page this run writes on, creating them as the task says. */
async function prepareTarget(store: Store, task: ScheduledTaskRow, now: Date) {
  const { db } = store;
  let notebookId = task.notebookId;
  let title: string;
  let template: PageTemplate;
  let created = false;
  const taskTemplate: PageTemplate = isTemplate(task.template) ? task.template : "blank";

  if (task.output === "notebook") {
    const date = formatInZone(now, task.timezone, { weekday: undefined, hour: undefined, minute: undefined, year: "numeric" });
    const nb = await insertNotebook(store, { title: `${task.notebookTitle || task.name} · ${date}`, template: taskTemplate });
    notebookId = nb.id;
    title = nb.title;
    template = taskTemplate;
    created = true;
  } else {
    if (!notebookId) throw new Error("The notebook this task writes to was deleted. Edit the task and pick another notebook.");
    const [nb] = await db
      .select({ title: notebooks.title, template: notebooks.template })
      .from(notebooks)
      .where(and(eq(notebooks.id, notebookId), eq(notebooks.userId, task.userId)))
      .limit(1);
    if (!nb) throw new Error("The notebook this task writes to was deleted. Edit the task and pick another notebook.");
    title = nb.title;
    template = isTemplate(nb.template) ? nb.template : "blank";
  }

  const doc = await getNotebookContent(store, notebookId!, template);
  const last = doc.pages.at(-1);
  // Write on the last page if it is still empty (a brand-new notebook); otherwise on a new page at the end.
  const reuse = last && !doc.elements.some((el) => el.pageId === last.id);
  const page = reuse ? last : { id: crypto.randomUUID(), template: taskTemplate };
  const working: NotebookDoc = reuse ? doc : { ...doc, pages: [...doc.pages, page] };
  return { notebookId: notebookId!, title, template, doc, working, pageId: page.id, created };
}

/** Saves what changed between `before` and `after`. Returns the number of changed elements and pages. */
async function persist(store: Store, notebookId: string, before: NotebookDoc, after: NotebookDoc) {
  const prior = new Map(before.elements.map((el) => [el.id, el]));
  const upserts = after.elements.filter((el) => prior.get(el.id) !== el);
  const kept = new Set(after.elements.map((el) => el.id));
  const deletedElementIds = before.elements.filter((el) => !kept.has(el.id)).map((el) => el.id);
  const pagesChanged = after.pages.length !== before.pages.length || after.pages.some((p, i) => p.id !== before.pages[i]?.id);
  const input = saveSchema.parse({
    notebookId,
    ...(pagesChanged ? { pages: after.pages } : {}),
    upserts,
    deletedElementIds,
  });
  await writeNotebookChanges(store, input);
  return upserts.length + deletedElementIds.length + Math.max(0, after.pages.length - before.pages.length);
}

function briefFor(task: ScheduledTaskRow, now: Date, pageId: string) {
  const local = formatInZone(now, task.timezone, { year: "numeric", timeZoneName: "short" });
  return `Scheduled run — nobody is watching.
This is an automatic run of the user's scheduled task "${task.name}" (${describeCron(task.cron)}, ${task.timezone}). The user's local time now: ${local}.
- Do not ask questions or wait for confirmation: make sensible assumptions and finish the whole task in this run.
- ${task.useBrowser ? "Get fresh, current information first: use the cloud browser for anything that changes over time (trends, news, videos, prices, releases). Be quick and focused — a few well-chosen sources, not exhaustive browsing." : "The cloud browser is off for this task: work from your own knowledge and the notebook."}
- Then write the results on the current page (id ${pageId}) with the notebook tools: a large title that includes today's date, short sections with highlighted headings, concise lists and tables of the findings, and link elements for the most important sources. If the content needs more room, keep writing: it flows onto new pages.
- Draw only if the task asks for a drawing or visual notes.
- You have about ${Math.round(AGENT_BUDGET_MS / 60_000)} minutes in total. Always write what you found to the page before you run out of time.
- Finish with a 2–4 sentence summary of what you found and wrote (it is shown in the run history).`;
}

export async function executeTaskRun(input: ExecuteInput): Promise<ExecuteResult> {
  if (!UUID.test(input.taskId)) return { status: "skipped", reason: "Unknown task." };
  if (input.ownerId && !UUID.test(input.ownerId)) return { status: "skipped", reason: "Unknown task." };
  // Writes are refused while the owner's data is moving; the run is skipped rather than lost half-way.
  let store: Store;
  try {
    store = input.ownerId ? await storeFor(input.ownerId, "write") : platformStore("");
  } catch (err) {
    return { status: "skipped", reason: err instanceof Error ? err.message : "The task's backend is unavailable." };
  }
  const { db } = store;
  const [task] = await db.select().from(scheduledTasks).where(eq(scheduledTasks.id, input.taskId)).limit(1);
  if (!task) return { status: "skipped", reason: "The task was deleted." };
  if (input.ownerId && task.userId !== input.ownerId) return { status: "skipped", reason: "Unknown task." };
  if (!store.own) {
    // A platform schedule: its owner may be moving (or have moved) their data to their own backend.
    try {
      if ((await storeFor(task.userId, "write")).own) return { status: "skipped", reason: "The task moved to its owner's own backend." };
    } catch (err) {
      return { status: "skipped", reason: err instanceof Error ? err.message : "The task's backend is unavailable." };
    }
    store = { ...store, ownerId: task.userId };
  }
  if (input.trigger === "schedule" && !task.enabled) return { status: "skipped", reason: "The task is paused." };

  const runId = await claimRun(store, task, input);
  if (!runId) return { status: "skipped", reason: "This run was already handled." };

  const started = Date.now();
  const now = new Date(started);
  await db.update(scheduledTasks).set({ lastStatus: "running", lastRunAt: now }).where(eq(scheduledTasks.id, task.id));
  const steps: TaskRunStep[] = [];
  let lastFlush = 0;
  const flush = (force = false) => {
    if (!force && Date.now() - lastFlush < STEP_FLUSH_MS) return;
    lastFlush = Date.now();
    void db.update(taskRuns).set({ steps: steps.slice(-MAX_STEPS) }).where(eq(taskRuns.id, runId)).catch(() => {});
  };
  const step = (label: string, url?: string) => {
    if (steps.at(-1)?.label === label) return;
    steps.push({ label, ...(url ? { url } : {}), at: Date.now() - started });
    flush();
  };
  const send = (event: AgentEvent) => {
    if (event.t === "tool" && event.name !== "thinking") step(event.label);
    else if (event.t === "browser_page") step(event.title || event.url, event.url);
    else if (event.t === "browser" && !steps.some((s) => s.label === "Opened the cloud browser")) step("Opened the cloud browser");
  };

  let target: Awaited<ReturnType<typeof prepareTarget>> | null = null;
  let text = "";
  let ops: AgentOp[] = [];
  let error: string | null = null;
  let release: (() => Promise<void>) | null = null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ABORT_AFTER_MS);
  try {
    const ai = await aiClientFor(task.userId);
    if ("missing" in ai) throw new Error(`AI is not configured. Set ${ai.missing}.`);
    // Each run is one AI use on the owner's plan.
    const reserved = await reserveAiUse(task.userId);
    if (!reserved.ok) throw new Error(reserved.error);
    release = reserved.release;
    const [user] = await platformDb.select({ id: users.id }).from(users).where(eq(users.id, task.userId)).limit(1);
    if (!user) throw new Error("The task's owner no longer exists.");

    target = await prepareTarget(store, task, now);
    await db.update(taskRuns).set({ notebookId: target.notebookId, pageId: target.pageId }).where(eq(taskRuns.id, runId));
    step(target.created ? `Created notebook “${target.title}”` : `Writing to “${target.title}”`);

    const context = buildPageContext(target.working, target.pageId, target.title, () => null);
    const result = await runNotebookAgent({
      userId: task.userId,
      client: ai.client,
      provider: ai.config,
      mode: "write",
      model: task.model === "fast" ? "fast" : "smart",
      messages: [{ role: "user", content: `Scheduled task “${task.name}”:\n${task.instructions}` }],
      context,
      signal: controller.signal,
      send,
      unattended: { brief: briefFor(task, now, target.pageId), deadline: started + AGENT_BUDGET_MS, allowBrowser: task.useBrowser },
    });
    text = result.text;
    ops = result.ops;
  } catch (err) {
    // Whatever the agent wrote before failing is still saved below.
    ops = (err as { ops?: AgentOp[] }).ops ?? ops;
    error = controller.signal.aborted ? "The run hit its time limit; what was written so far is saved." : err instanceof Error && !("status" in err) ? err.message : agentErrorMessage(err);
    console.error("Scheduled run failed", err);
  } finally {
    clearTimeout(timer);
  }

  let changes = 0;
  if (target) {
    try {
      // A reply with findings but no page changes: write the reply itself onto the page.
      if (!ops.length && text) ops = authoredToOps(markdownToPieces(text, target.template), target.pageId);
      if (ops.length) {
        step("Saving to the notebook");
        const applied = applyAgentOps(target.working, ops, { currentPageId: target.pageId, template: target.template });
        changes = await persist(store, target.notebookId, target.doc, applied.doc);
      }
    } catch (err) {
      console.error("Saving a scheduled run failed", err);
      error ??= "The results could not be saved to the notebook.";
    }
  }

  const status = error && !changes ? "failed" : "succeeded";
  // A run that produced nothing doesn't use up the plan's AI allowance.
  if (status === "failed" && !text) await release?.();
  if (status === "failed") await notifyTaskFailure(task.userId, task, error);
  const finishedAt = new Date();
  await db
    .update(taskRuns)
    .set({
      status,
      finishedAt,
      durationMs: finishedAt.getTime() - started,
      summary: text || null,
      error,
      changes,
      steps: steps.slice(-MAX_STEPS),
    })
    .where(eq(taskRuns.id, runId));
  await db
    .update(scheduledTasks)
    .set({ lastRunAt: now, lastStatus: status })
    .where(eq(scheduledTasks.id, task.id));
  await syncFromJobs(store, task);

  return { status, runId, summary: text || undefined, error: error ?? undefined };
}
