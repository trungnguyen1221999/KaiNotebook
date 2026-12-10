import "server-only";

import type OpenAI from "openai";
import { z } from "zod";
import type { ChatCompletionFunctionTool, ChatCompletionMessageParam } from "openai/resources/chat/completions";

import { runAgentLoop, systemMessage } from "@/lib/agent/loop";
import { BROWSER_RULES } from "@/lib/agent/prompt";
import type { AgentEvent, AgentModel } from "@/lib/agent/protocol";
import type { ProviderConfig } from "@/lib/agent/provider";
import { browserEnabled } from "@/lib/browser/session";
import { BROWSER_TOOLS, BROWSER_TOOL_NAMES, BrowserRun } from "@/lib/browser/tools";
import { storeFor } from "@/lib/data/store";
import { LimitError } from "@/lib/billing/service";
import { insertNotebook } from "@/lib/notebooks/persist";
import { PAGE_TEMPLATES, TEMPLATE_KEYS, isTemplate, type PageTemplate } from "@/lib/notebooks/templates";
import { WEEKDAY_NAMES, describeFrequency, formatInZone, isValidTimezone, parseTime, formatTime, type Frequency } from "@/lib/scheduler/cron";
import * as service from "@/lib/scheduler/service";
import { scheduleDraftSchema, type NotebookOption, type ScheduleDraft, type TaskSummary } from "@/lib/scheduler/types";

/**
 * The dashboard assistant: creates notebooks, sets up scheduled agent tasks
 * (shown as a form in the chat for the user to confirm), manages them, reads
 * run history, and can browse the web with the cloud browser.
 */

const MAX_STEPS = 8;
const MAX_TURNS = 32;

const frequencyInput = z.object({
  kind: z.enum(["daily", "weekdays", "weekly", "monthly", "hourly", "custom"]),
  time: z.string().optional().describe('24h "HH:MM" in the user\'s timezone, for daily / weekdays / weekly / monthly. E.g. "08:00".'),
  days: z.array(z.string()).optional().describe('weekly: weekday names, e.g. ["Mon", "Thu"].'),
  day: z.number().optional().describe("monthly: day of the month, 1–28."),
  every: z.number().optional().describe("hourly: run every N hours (1–12)."),
  minute: z.number().optional().describe("hourly: minute past the hour."),
  cron: z.string().optional().describe("custom: a five-field cron expression. Only when no other kind fits."),
});

const proposeInput = z.object({
  task_id: z.string().optional().describe("To change an existing scheduled task, its id. Omit for a new task."),
  name: z.string().describe('Short task name, e.g. "Morning AI trends".'),
  instructions: z
    .string()
    .describe(
      "The complete brief the unattended agent follows on every run: what to research (topic/niche, which sites, e.g. Google Trends and YouTube sorted by upload date), what to collect (e.g. top 10 with title, link and views), and how to lay out the notebook page (sections, tables, takeaways). Written as instructions to the agent, self-contained.",
    ),
  frequency: frequencyInput,
  timezone: z.string().optional().describe("IANA timezone. Omit to use the user's."),
  destination: z
    .object({
      kind: z.enum(["existing", "new", "per_run"]).describe("existing: add a page to one of the user's notebooks each run. new: create one notebook now and add a page to it each run. per_run: a fresh notebook every run."),
      notebook_id: z.string().optional().describe("existing: the notebook's id."),
      title: z.string().optional().describe("new / per_run: the notebook name."),
    })
    .optional()
    .describe("Where results go. Default: a new notebook named after the task."),
  template: z.enum(TEMPLATE_KEYS as [string, ...string[]]).optional().describe("Page template for pages the task writes. Default blank."),
  use_browser: z.boolean().optional().describe("Let the agent browse the web for current information. Default true."),
  model: z.enum(["fast", "smart"]).optional().describe("smart (default) for research and writing; fast for simple tasks."),
  note: z.string().optional().describe("One short line shown above the form, e.g. the assumptions you made."),
});

const askInput = z.object({
  question: z.string().describe("One short question."),
  options: z.array(z.string()).min(2).max(5).describe("2–5 likely answers as quick-reply chips (a few words each). The user can also type their own."),
});

const createNotebookInput = z.object({
  title: z.string().describe("Notebook name."),
  template: z.enum(TEMPLATE_KEYS as [string, ...string[]]).optional().describe("Page template. Default blank."),
});

const manageInput = z.object({
  task_id: z.string(),
  action: z.enum(["pause", "resume", "run_now", "delete"]).describe("delete shows the user a confirmation; it is not deleted until they confirm."),
});

const historyInput = z.object({
  task_id: z.string().optional().describe("Only this task's runs. Omit for all tasks."),
  limit: z.number().int().min(1).max(20).optional(),
});

function tool(name: string, description: string, schema: z.ZodType): ChatCompletionFunctionTool {
  const parameters = z.toJSONSchema(schema) as Record<string, unknown>;
  delete parameters.$schema;
  return { type: "function", function: { name, description, parameters } };
}

const DASHBOARD_TOOLS: ChatCompletionFunctionTool[] = [
  tool(
    "propose_schedule",
    "Show the user a schedule form in the chat, prefilled with your proposal, to review, change and confirm. Nothing is scheduled until they press Schedule. Also used to change an existing task (pass task_id).",
    proposeInput,
  ),
  tool("ask_user", "Ask one follow-up question with quick-reply options, when you need information you can't sensibly assume. Don't repeat the question in your text.", askInput),
  tool("create_notebook", "Create a new notebook for the user right away and show it in the chat.", createNotebookInput),
  tool("manage_scheduled_task", "Pause, resume, run now, or (after the user confirms) delete a scheduled task.", manageInput),
  tool("show_scheduled_tasks", "Show the user's scheduled tasks as cards in the chat.", z.object({})),
  tool("show_run_history", "Show recent runs (status, summary, notebook) in the chat, and return them so you can answer questions about results.", historyInput),
];

const DAY_INDEX: Record<string, number> = Object.fromEntries(
  WEEKDAY_NAMES.flatMap((d, i) => [
    [d.toLowerCase(), i],
    [["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"][i], i],
  ]),
);

/** Turns the model's loose frequency into a valid one, filling sensible defaults. */
function coerceFrequency(f: z.infer<typeof frequencyInput>): Frequency {
  const time = formatTime(parseTime(f.time ?? "08:00").h, parseTime(f.time ?? "08:00").m);
  switch (f.kind) {
    case "weekdays":
      return { kind: "weekdays", time };
    case "weekly": {
      const days = (f.days ?? []).map((d) => DAY_INDEX[d.trim().toLowerCase().slice(0, 3)] ?? DAY_INDEX[d.trim().toLowerCase()]).filter((d) => d !== undefined);
      return { kind: "weekly", days: days.length ? [...new Set(days)] : [1], time };
    }
    case "monthly":
      return { kind: "monthly", day: Math.min(28, Math.max(1, Math.round(f.day ?? 1))), time };
    case "hourly":
      return { kind: "hourly", every: Math.min(12, Math.max(1, Math.round(f.every ?? 1))), minute: Math.min(59, Math.max(0, Math.round(f.minute ?? 0))) };
    case "custom":
      return f.cron ? { kind: "custom", cron: f.cron } : { kind: "daily", time };
    default:
      return { kind: "daily", time };
  }
}

const problem = (err: z.ZodError) => err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");

const compactTask = (t: TaskSummary) => ({
  id: t.id,
  name: t.name,
  schedule: `${t.schedule} (${t.timezone})`,
  status: t.status,
  writes_to: t.destination.kind === "per_run" ? `a new notebook each run (“${t.destination.title}”)` : (t.destination.title ?? "a deleted notebook"),
  next_run: t.nextRunAt,
  last_run: t.lastRunAt ? `${t.lastRunAt} (${t.lastStatus})` : null,
});

export type DashboardAgentInput = {
  userId: string;
  userName: string | null;
  client: OpenAI;
  provider: ProviderConfig;
  model: AgentModel;
  timezone: string;
  messages: { role: "user" | "assistant"; content: string }[];
  browserSessionId?: string;
  signal: AbortSignal;
  send: (event: AgentEvent) => void;
};

export async function runDashboardAgent(input: DashboardAgentInput) {
  const { userId, send } = input;
  const timezone = isValidTimezone(input.timezone) ? input.timezone : "UTC";
  const [notebooks, tasks] = await Promise.all([service.notebookOptions(userId), service.listTasks(userId)]);
  const notebookIds = new Set(notebooks.map((n) => n.id));
  const uiId = () => crypto.randomUUID();

  const browsing = await browserEnabled(userId);
  const tools = [...DASHBOARD_TOOLS, ...(browsing ? BROWSER_TOOLS : [])];
  const limits = { maxSteps: MAX_STEPS };
  const schedulingNote = await service.schedulingProblemFor(userId);

  const stable = `You are the AI agent on the dashboard of a digital notebook app${input.userName ? `, helping ${input.userName.split(/\s+/)[0]}` : ""}. Notebooks hold pages the AI agent can write on: text, lists, tables, links, sticky notes and hand-drawn diagrams and sketchnotes.
You can create notebooks, and you set up scheduled tasks: recurring jobs where an AI agent runs unattended at set times — with every notebook ability plus a cloud browser for live web research — and writes its results into a notebook. You can also browse the web yourself to answer questions.

Scheduling a task:
- A task needs three things: WHAT to do (specific: topic or niche, sources, what to collect), WHEN (frequency and time), and WHERE the results go (a new page in an existing notebook, a new notebook created now, or a fresh notebook each run).
- If WHAT is too vague to do well (e.g. "trending topics" with no niche or field, "news" with no subject), ask one concise follow-up with ask_user, offering 3–5 likely options. If WHEN is missing entirely, ask too. Never ask about anything with a sensible default: timezone (the user's), destination (a new notebook named after the task, or the obvious existing notebook if one matches), browser (on for anything current), model (smart), template (blank). Ask at most one question per turn, and only what you need.
- As soon as you know enough, call propose_schedule. Write "instructions" as a complete, self-contained brief for the unattended agent: the sites to check (e.g. Google Trends "Trending now" for the region, YouTube search filtered to this week / sorted by views), what to collect (e.g. the top 10 with title, link, channel and views), and how to lay out the page (a dated title, a section per source, a table, 3 key takeaways).
- After propose_schedule, reply with one short sentence inviting the user to review and confirm the form. Never say a task is scheduled until a message shows the user confirmed it ("[Schedule form: confirmed …]").
- To change a task, call propose_schedule with its task_id and the full updated details.
- Pause, resume and run now: call manage_scheduled_task directly when asked. Delete: call it with action delete; the user confirms in the chat.
- Runs can be at most every 15 minutes. Each run has about 4 minutes, so keep briefs focused.${schedulingNote ? `\n- Setup problem: ${schedulingNote} Tasks can still be saved and started with run_now, but they won't run on their schedule until this is fixed — mention it briefly when the user schedules something.` : ""}

Notebooks: create_notebook makes one at once. Infer a good name from the request; ask only if there's nothing to go on.

Style: short, friendly Markdown. The cards and forms you show already contain their details, so don't repeat them in text.
${browsing ? `\n${BROWSER_RULES}\n` : ""}`;

  const now = new Date();
  const dynamic = `The user's timezone is ${timezone}; their local time now is ${formatInZone(now, timezone, { year: "numeric", timeZoneName: "short" })}.

The user's notebooks (newest first; id — title):
${notebooks.length ? notebooks.slice(0, 60).map((n) => `- ${n.id} — ${n.emoji} ${n.title}`).join("\n") : "(none yet)"}

The user's scheduled tasks:
${tasks.length ? tasks.map((t) => `- ${JSON.stringify(compactTask(t))}`).join("\n") : "(none yet)"}`;

  const history: ChatCompletionMessageParam[] = [
    systemMessage(input.provider, stable, dynamic),
    ...input.messages.map((m) => ({ role: m.role, content: m.content }) as ChatCompletionMessageParam),
  ];

  const browser = browsing || input.browserSessionId ? new BrowserRun(userId, input.browserSessionId, send) : null;

  const parse = <T>(schema: z.ZodType<T>, raw: string): { ok: true; data: T } | { ok: false; error: string } => {
    let json: unknown;
    try {
      json = raw.trim() ? JSON.parse(raw) : {};
    } catch {
      return { ok: false, error: "Arguments were not valid JSON." };
    }
    const r = schema.safeParse(json);
    return r.success ? { ok: true, data: r.data } : { ok: false, error: problem(r.error) };
  };

  const runTool = async (name: string, raw: string): Promise<object> => {
    switch (name) {
      case "propose_schedule": {
        const p = parse(proposeInput, raw);
        if (!p.ok) return { error: p.error };
        const a = p.data;
        const existing = a.task_id ? tasks.find((t) => t.id === a.task_id) : undefined;
        if (a.task_id && !existing) return { error: `No scheduled task with id ${a.task_id}.` };
        const d = a.destination;
        const destination: ScheduleDraft["destination"] =
          d?.kind === "existing" && d.notebook_id && notebookIds.has(d.notebook_id)
            ? { kind: "existing", notebookId: d.notebook_id }
            : d?.kind === "per_run"
              ? { kind: "per_run", title: (d.title || a.name).slice(0, 60) }
              : !d && existing?.destination.notebookId
                ? { kind: "existing", notebookId: existing.destination.notebookId }
                : { kind: "new", title: (d?.title || a.name).slice(0, 80) };
        const draft: ScheduleDraft = {
          name: a.name.slice(0, 100),
          instructions: a.instructions.slice(0, 4000),
          frequency: coerceFrequency(a.frequency),
          timezone: a.timezone && isValidTimezone(a.timezone) ? a.timezone : timezone,
          destination,
          template: a.template && isTemplate(a.template) ? a.template : "blank",
          useBrowser: a.use_browser ?? true,
          model: a.model ?? "smart",
        };
        const check = scheduleDraftSchema.safeParse(draft);
        send({
          t: "ui",
          ui: {
            kind: "schedule_form",
            id: existing?.id ?? uiId(),
            draft,
            notebooks: notebooks as NotebookOption[],
            ...(a.note ? { note: a.note.slice(0, 200) } : {}),
            ...(existing ? { taskId: existing.id } : {}),
          },
        });
        return {
          shown: true,
          schedule: describeFrequency(draft.frequency),
          ...(check.success ? {} : { form_warning: check.error.issues[0]?.message }),
          note: "The form is now in the chat for the user to review and confirm. Reply with one short sentence; do not restate the details.",
        };
      }
      case "ask_user": {
        const p = parse(askInput, raw);
        if (!p.ok) return { error: p.error };
        send({ t: "ui", ui: { kind: "question", id: uiId(), question: p.data.question.slice(0, 300), options: p.data.options.map((o) => o.slice(0, 80)) } });
        return { shown: true, note: "The question is shown with quick replies. End your turn now; don't repeat the question." };
      }
      case "create_notebook": {
        const p = parse(createNotebookInput, raw);
        if (!p.ok) return { error: p.error };
        const title = p.data.title.trim().slice(0, 80) || "Untitled notebook";
        const template = (p.data.template && isTemplate(p.data.template) ? p.data.template : "blank") as PageTemplate;
        let nb: Awaited<ReturnType<typeof insertNotebook>>;
        try {
          nb = await insertNotebook(await storeFor(userId, "write"), { title, template });
        } catch (err) {
          // The plan's notebook limit: say so instead of failing the run.
          if (err instanceof LimitError) {
            return { error: `${err.message} Tell the user they can upgrade on the Pricing page (/dashboard/pricing) or connect CloudHike in Settings.` };
          }
          throw err;
        }
        notebooks.unshift({ id: nb.id, title: nb.title, emoji: nb.emoji });
        notebookIds.add(nb.id);
        send({ t: "ui", ui: { kind: "notebook", id: uiId(), notebook: nb } });
        return { notebook_id: nb.id, title: nb.title, template: PAGE_TEMPLATES[template].name, url: `/notebooks/${nb.id}` };
      }
      case "manage_scheduled_task": {
        const p = parse(manageInput, raw);
        if (!p.ok) return { error: p.error };
        const task = tasks.find((t) => t.id === p.data.task_id);
        if (!task) return { error: `No scheduled task with id ${p.data.task_id}.` };
        if (p.data.action === "delete") {
          send({ t: "ui", ui: { kind: "confirm_delete", id: uiId(), task } });
          return { shown: true, note: "A delete confirmation is shown. The task is deleted only if the user confirms it there." };
        }
        const result =
          p.data.action === "run_now"
            ? await service.runTaskNow(userId, task.id)
            : await service.setTaskEnabled(userId, task.id, p.data.action === "resume");
        if (!result.ok) return { error: result.error };
        const action = p.data.action === "run_now" ? "started" : p.data.action === "pause" ? "paused" : "resumed";
        send({ t: "ui", ui: { kind: "task", id: uiId(), task: result.task, action } });
        return { ok: true, action, task: compactTask(result.task), ...(action === "started" ? { note: "The run takes a few minutes; results appear in Run history and in the notebook." } : {}) };
      }
      case "show_scheduled_tasks": {
        const fresh = await service.listTasks(userId);
        send({ t: "ui", ui: { kind: "tasks", id: uiId(), tasks: fresh } });
        return { shown: fresh.length, tasks: fresh.map(compactTask) };
      }
      case "show_run_history": {
        const p = parse(historyInput, raw);
        if (!p.ok) return { error: p.error };
        const runs = await service.listRuns(userId, { taskId: p.data.task_id, limit: p.data.limit ?? 5 });
        send({ t: "ui", ui: { kind: "runs", id: uiId(), runs } });
        return {
          shown: runs.length,
          runs: runs.map((r) => ({ task: r.taskName, status: r.status, at: r.startedAt ?? r.createdAt, notebook: r.notebookTitle, summary: r.summary?.slice(0, 600), error: r.error })),
        };
      }
      default:
        return { error: `Unknown tool ${name}.` };
    }
  };

  try {
    await runAgentLoop({
      client: input.client,
      provider: input.provider,
      model: input.model,
      history,
      tools,
      limits,
      think: true,
      signal: input.signal,
      send,
      forceFinal: () => !!browser?.takeover,
      runTool: async (call) => {
        if (BROWSER_TOOL_NAMES.has(call.name) && browser && browsing) {
          limits.maxSteps = Math.max(limits.maxSteps, MAX_TURNS);
          return browser.takeover && call.name !== "request_user_takeover"
            ? { error: "The user has control of the browser now. Reply to them instead." }
            : (await browser.run(call.name, call.args)).result;
        }
        try {
          return await runTool(call.name, call.args);
        } catch (err) {
          console.error(`Dashboard tool ${call.name} failed`, err);
          return { error: "That action failed on the server. Tell the user and suggest trying again." };
        }
      },
    });
    await browser?.finish("answered");
  } catch (err) {
    await browser?.finish(input.signal.aborted ? "aborted" : "answered").catch(() => {});
    throw err;
  }
}
