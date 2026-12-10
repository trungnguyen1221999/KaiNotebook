import "server-only";

import type OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";

import { DOCUMENT_TOOLS, DOCUMENT_TOOL_NAMES, DocumentIndex, runDocumentTool, terms } from "@/lib/agent/documents";
import { runAgentLoop, systemMessage } from "@/lib/agent/loop";
import type { AgentDocument, AgentEvent, AgentMode, AgentModel, AgentOp, PageContext, SelectionContent } from "@/lib/agent/protocol";
import { withSelection } from "@/lib/agent/selection";
import { buildSystemPrompt } from "@/lib/agent/prompt";
import type { ProviderConfig } from "@/lib/agent/provider";
import { wantsDrawing, wantsIllustration, wantsSketchnote } from "@/lib/agent/skills";
import { AgentWorkspace, CHAT_TOOLS, DRAWING_TOOLS, TOOL_LABELS, WRITE_TOOLS } from "@/lib/agent/tools";
import { browserEnabled } from "@/lib/browser/session";
import { BROWSER_TOOLS, BROWSER_TOOL_NAMES, BrowserRun } from "@/lib/browser/tools";

/**
 * Most model turns per run; each turn may call several tools. The last turn
 * has tools switched off, so a run always ends with an answer instead of
 * stopping mid-way after a tool call.
 */
const MAX_STEPS = { write: 12, chat: 6 } as const;
/**
 * Turn limit once the agent starts using the cloud browser: each browser
 * action is one turn (it returns the next snapshot), so a task needs many.
 */
const MAX_TURNS = 32;
/** A follow-up shorter than this many keywords also searches the documents with the previous question. */
const FOLLOW_UP_TERMS = 6;

export type NotebookAgentInput = {
  userId: string;
  client: OpenAI;
  provider: ProviderConfig;
  mode: AgentMode;
  model: AgentModel;
  messages: { role: "user" | "assistant"; content: string; selection?: SelectionContent }[];
  context: PageContext;
  documents?: AgentDocument[];
  browserSessionId?: string;
  signal: AbortSignal;
  send: (event: AgentEvent) => void;
  /**
   * Set for scheduled runs: nobody is watching, so the agent can't hand the
   * browser over, and it wraps up before `deadline` (epoch ms).
   */
  unattended?: { brief: string; deadline: number; allowBrowser: boolean };
};

/**
 * One notebook agent run, as the notebook panel and scheduled tasks share it:
 * notebook tools (write mode), drawing, attached documents and the cloud
 * browser. Changes are returned as ops; the caller applies them.
 */
export async function runNotebookAgent(input: NotebookAgentInput): Promise<{ text: string; ops: AgentOp[] }> {
  const { mode, messages, context, signal, send, unattended } = input;
  const write = mode === "write";
  const workspace = new AgentWorkspace(context.pageId, context.elements, [context.pageId, ...context.otherPages.map((p) => p.id)]);
  const docs = new DocumentIndex(input.documents ?? []);
  const userTurns = messages.filter((m) => m.role === "user");
  const request = userTurns.at(-1)?.content ?? "";
  // "What about the second one?" has no keywords of its own: look it up together with the question before it.
  const query = terms(request).length < FOLLOW_UP_TERMS ? userTurns.slice(-2).map((m) => m.content).join("\n") : request;

  // A request for a picture always gets one: the first step must draw. Illustrated notes get a whole sketchnote page.
  // A picture of a physical thing's parts gets a labeled illustration, not boxes.
  const mustSketch = wantsSketchnote(request);
  const mustIllustrate = !mustSketch && wantsIllustration(request);
  // Drawing tools are only offered when the user explicitly asks for a drawing; otherwise the answer is text.
  const mustDraw = wantsDrawing(request);
  const forced = mustSketch ? "draw_sketchnote" : mustIllustrate ? "draw_illustration" : "draw_diagram";
  const forceExact = mustSketch || mustIllustrate;
  // A scheduled task usually researches first and draws after, so it is never forced to draw on its first step.
  const forceDraw = mustDraw && !unattended;
  // Thinking can't be combined with a forced tool call, and must stay on or off for a whole tool loop.
  const think = !forceDraw;
  const searchable = !docs.empty && !docs.inline;
  const notebookTools = (write ? WRITE_TOOLS : CHAT_TOOLS).filter((t) => mustDraw || !DRAWING_TOOLS.has(t.function.name));
  // The cloud browser is offered for every request when Browserbase is configured; the prompt says when to use it.
  // Not alongside a forced drawing, which must come first.
  const browsing = !forceDraw && (!unattended || unattended.allowBrowser) && (await browserEnabled(input.userId));
  // Nobody can take over the browser in an unattended run.
  const browserTools = unattended ? BROWSER_TOOLS.filter((t) => t.function.name !== "request_user_takeover") : BROWSER_TOOLS;
  const tools = [...notebookTools, ...(searchable ? DOCUMENT_TOOLS : []), ...(browsing ? browserTools : [])];
  const limits = { maxSteps: MAX_STEPS[mode] as number };

  const prompt = buildSystemPrompt({
    mode,
    context,
    documents: docs,
    request,
    query,
    browser: browsing ? { resumed: !!input.browserSessionId } : null,
    unattended: unattended?.brief,
  });
  const history: ChatCompletionMessageParam[] = [
    // The stable part (rules and documents) is cached between turns and tool steps; the page part is not.
    systemMessage(input.provider, prompt.stable, prompt.dynamic),
    ...messages.map((m) => ({ role: m.role, content: m.role === "user" ? withSelection(m.content, m.selection) : m.content }) as ChatCompletionMessageParam),
  ];

  const browser = browsing || input.browserSessionId ? new BrowserRun(input.userId, input.browserSessionId, send) : null;
  try {
    const { text } = await runAgentLoop({
      client: input.client,
      provider: input.provider,
      model: input.model,
      history,
      tools,
      limits,
      think,
      signal,
      send,
      // Chat must draw first; write mode must act, but may start with a title before its diagrams.
      toolChoice: (step) =>
        step === 0 && forceDraw ? (write && !forceExact ? "required" : { type: "function", function: { name: forced } }) : "auto",
      // After handing the browser to the user, or when a scheduled run is nearly out of time, the next turn only writes the reply.
      forceFinal: () => !!browser?.takeover || (!!unattended && Date.now() > unattended.deadline),
      onCallName: (slot) => {
        // Document tools report a label with their arguments once they run.
        if (TOOL_LABELS[slot.name]) send({ t: "tool", name: slot.name, label: TOOL_LABELS[slot.name] });
      },
      onCallArgs: (slot) => {
        // Draw as it is written: every new node, edge, section or note shows up right away.
        if (!DRAWING_TOOLS.has(slot.name)) return;
        const diagramId = (slot.meta.diagramId ??= crypto.randomUUID()) as string;
        const op = workspace.preview(slot.name, slot.args, diagramId);
        const key = op && JSON.stringify(op.op === "diagram" ? op.diagram : op.op === "sketchnote" ? op.sketchnote : op.illustration);
        if (op && key !== slot.meta.previewKey) {
          slot.meta.previewKey = key;
          send({ t: "op", op });
        }
      },
      runTool: async (call) => {
        const name = call.name;
        if (BROWSER_TOOL_NAMES.has(name) && browser && browsing) {
          if (unattended && name === "request_user_takeover") {
            return { error: "Nobody is watching this scheduled run, so no one can sign in or solve a check. Skip this site and use another source." };
          }
          // Browser tasks take one turn per action: allow up to MAX_TURNS once one starts.
          limits.maxSteps = Math.max(limits.maxSteps, MAX_TURNS);
          return browser.takeover && name !== "request_user_takeover"
            ? { error: "The user has control of the browser now. Reply to them instead." }
            : (await browser.run(name, call.args)).result;
        }
        if (DOCUMENT_TOOL_NAMES.has(name)) {
          const outcome = runDocumentTool(docs, name, call.args);
          send({ t: "tool", name, label: outcome.label });
          return outcome.result;
        }
        const allowed = (write || DRAWING_TOOLS.has(name)) && (mustDraw || !DRAWING_TOOLS.has(name));
        const diagramId = call.meta.diagramId as string | undefined;
        const outcome = allowed
          ? workspace.run(name, call.args, { id: diagramId })
          : ({
              ok: false,
              error: DRAWING_TOOLS.has(name)
                ? "Drawing is only available when the user asks for a diagram or drawing. Answer in text."
                : "Only the drawing and document tools are available in chat mode.",
            } as const);
        if (outcome.ok) send({ t: "op", op: outcome.op });
        // Take back a live preview whose finished call was rejected.
        else if (call.meta.previewKey && diagramId) send({ t: "drop", id: diagramId });
        return outcome.ok ? outcome.result : { error: outcome.error };
      },
    });
    // The final answer is in: close the browser (unless the user was asked to take over).
    await browser?.finish("answered");
    return { text, ops: workspace.ops };
  } catch (err) {
    // Stopped, or the user took control mid-run: the client closes it, or the idle timer does.
    await browser?.finish(signal.aborted && !unattended ? "aborted" : "answered").catch(() => {});
    throw Object.assign(err instanceof Error ? err : new Error(String(err)), { ops: workspace.ops });
  }
}
