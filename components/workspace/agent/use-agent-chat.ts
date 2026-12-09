"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useBilling } from "@/components/billing/billing-provider";
import type { CapturedSelection } from "@/components/workspace/ai-cursor/capture-selection";
import { newId } from "@/components/workspace/element-factory";
import {
  DEFAULT_MODEL,
  DOCUMENT_LIMIT_BYTES,
  SELECTION_IMAGE_LIMIT,
  type AgentDocument,
  type AgentEvent,
  type AgentMode,
  type AgentModel,
  type AgentOp,
  type AgentRequest,
  type PageContext,
  type SelectionContent,
  type TakeoverKind,
} from "@/lib/agent/protocol";
import type { ChatUI, UIState } from "@/lib/scheduler/types";

/** The cloud browser as one reply shows it. */
export type BrowserView = {
  sessionId: string;
  liveUrl: string;
  /** `starting` until the session is up; `moved` when a later reply continues in it. */
  status: "starting" | "live" | "closed" | "moved";
  url?: string;
  title?: string;
  /** Pages visited in this reply. */
  pages: number;
  /** What the agent is doing right now. */
  action?: string;
  /** The agent asked the user to take control. */
  takeover?: { reason: string; kind: TakeoverKind } | null;
};

export type AgentPlan = { steps: string[]; current: number };

/** A cloud browser left idle this long (no run, user not in control) is closed. */
export const BROWSER_IDLE_MS = 2 * 60_000;
const HEARTBEAT_MS = 45_000;
const CONTINUE_MESSAGE = "I'm done in the browser. Please continue.";

function postBrowser(sessionId: string, action: "touch" | "close", beacon = false) {
  const body = JSON.stringify({ sessionId, action });
  if (beacon && typeof navigator !== "undefined" && navigator.sendBeacon?.("/api/agent/browser", body)) return;
  void fetch("/api/agent/browser", { method: "POST", body, keepalive: true }).catch(() => {});
}

/** Page content picked with the AI cursor, attached to a message. */
export type ChatSelection = SelectionContent & { id: string; label: string; loading: boolean };

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode: AgentMode;
  status: "streaming" | "done" | "error";
  error?: string;
  /** Tool steps shown while a write-mode run works. */
  steps: string[];
  /** Write-mode changes the run applied. */
  /** Page content the user attached to this message. */
  selection?: ChatSelection;
  applied?: { tag: string; count: number; outcome?: "kept" | "discarded" } | null;
  /** The cloud browser this reply used, shown live. */
  browser?: BrowserView | null;
  /** The agent's plan for a browser task. */
  plan?: AgentPlan | null;
  /** Generative UI blocks (dashboard agent): forms, cards and quick replies. */
  ui?: ChatUI[];
};

/** How a UI block reads in the history sent back to the agent, so it knows what the user did with it. */
function describeUI(ui: ChatUI): string {
  const state = ui.state ?? { status: "open" };
  switch (ui.kind) {
    case "schedule_form":
      if (state.status === "confirmed") {
        return `[Schedule form: confirmed — the user ${ui.taskId ? "saved changes to" : "scheduled"} task “${state.task.name}” (id ${state.task.id}): ${state.task.schedule}, ${state.task.timezone}.]`;
      }
      if (state.status === "cancelled") return `[Schedule form for “${ui.draft.name}”: dismissed by the user.]`;
      return `[Schedule form for “${ui.draft.name}” shown; not confirmed yet.]`;
    case "question":
      return `[Asked: ${ui.question} Options: ${ui.options.join(" / ")}]`;
    case "notebook":
      return `[Created notebook “${ui.notebook.title}” (id ${ui.notebook.id}).]`;
    case "task":
      return `[Task “${ui.task.name}” ${ui.action ?? "shown"}.]`;
    case "tasks":
      return `[Showed ${ui.tasks.length} scheduled task${ui.tasks.length === 1 ? "" : "s"}.]`;
    case "runs":
      return `[Showed ${ui.runs.length} recent run${ui.runs.length === 1 ? "" : "s"}.]`;
    case "confirm_delete":
      return state.status === "deleted"
        ? `[The user deleted task “${ui.task.name}”.]`
        : state.status === "cancelled"
          ? `[The user kept task “${ui.task.name}” (did not delete).]`
          : `[Asked the user to confirm deleting “${ui.task.name}”.]`;
  }
}

const MODEL_KEY = "notebook:agent-model:v2";
const MAX_DOCUMENTS = 3;

type Options = {
  /** Where requests go: the notebook agent (default) or another agent speaking the same protocol. */
  endpoint?: string;
  /** Reads the current page fresh, right before each request. Without it, no page context or documents are sent. */
  getContext?: () => PageContext;
  /** Extra fields for each request (e.g. the user's timezone). */
  extraBody?: () => Record<string, unknown>;
  /** Applies a finished run as one undo step; returns its tag and change count. */
  applyOps?: (ops: AgentOp[], messageId: string) => { tag: string; count: number } | null;
  /** Shows a run's changes on the page while it streams, before `applyOps` commits them. */
  previewOps?: (ops: AgentOp[], messageId: string) => void;
};

/** Reads newline-delimited JSON events from a fetch body. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<AgentEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) yield JSON.parse(line) as AgentEvent;
    }
  }
  if (buffer.trim()) yield JSON.parse(buffer) as AgentEvent;
}

export function useAgentChat({ endpoint = "/api/agent", getContext, extraBody, applyOps: applyOpsOption, previewOps }: Options) {
  const applyOps = useCallback(
    (ops: AgentOp[], messageId: string) => applyOpsOption?.(ops, messageId) ?? null,
    [applyOpsOption],
  );
  const { noteAiUse, markAiExhausted, openUpgrade } = useBilling();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [documents, setDocuments] = useState<AgentDocument[]>([]);
  /** What the next message is about, picked with the AI cursor. */
  const [selection, setSelectionState] = useState<ChatSelection | null>(null);
  const selectionRef = useRef<ChatSelection | null>(null);
  const setSelection = useCallback((s: ChatSelection | null) => {
    selectionRef.current = s;
    setSelectionState(s);
  }, []);
  const [uploading, setUploading] = useState<string | null>(null);
  const [mode, setMode] = useState<AgentMode>("chat");
  const [model, setModelState] = useState<AgentModel>(DEFAULT_MODEL);
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  /** The open cloud browser, if any: sent with each request so the agent continues in it. */
  const [browserId, setBrowserId] = useState<string | null>(null);
  const browserRef = useRef<string | null>(null);
  /** The user is driving the live browser themselves. */
  const [controlling, setControlling] = useState(false);
  /** Set when a run is stopped so the user can take over: the browser stays open. */
  const handoffRef = useRef(false);
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  });

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(MODEL_KEY);
    } catch {
      // Storage blocked: keep the default model.
    }
    if (saved !== "fast" && saved !== "smart") return;
    const frame = requestAnimationFrame(() => setModelState(saved as AgentModel));
    return () => cancelAnimationFrame(frame);
  }, []);

  const setModel = useCallback((m: AgentModel) => {
    setModelState(m);
    try {
      window.localStorage.setItem(MODEL_KEY, m);
    } catch {
      // Not remembered; still used for this session.
    }
  }, []);

  const patch = (id: string, fn: (m: ChatMessage) => ChatMessage) => setMessages((list) => list.map((m) => (m.id === id ? fn(m) : m)));

  const setBrowser = (id: string | null) => {
    browserRef.current = id;
    setBrowserId(id);
    if (!id) setControlling(false);
  };

  /** Marks a session closed everywhere it is shown. */
  const markClosed = (sessionId: string) =>
    setMessages((list) =>
      list.map((m) =>
        m.browser?.sessionId === sessionId && m.browser.status === "live" ? { ...m, browser: { ...m.browser, status: "closed", action: undefined } } : m,
      ),
    );

  /** Closes the open cloud browser now. */
  const closeBrowser = useCallback((beacon = false) => {
    const id = browserRef.current;
    if (!id) return;
    postBrowser(id, "close", beacon);
    markClosed(id);
    setBrowser(null);
  }, []);

  const send = useCallback(
    async (text: string, modeOverride?: AgentMode) => {
      const content = text.trim();
      if (!content || abortRef.current) return;
      const picked = selectionRef.current;
      if (picked?.loading) return;
      const runMode = modeOverride ?? mode;
      if (modeOverride) setMode(modeOverride);

      const user: ChatMessage = { id: newId(), role: "user", content, mode: runMode, status: "done", steps: [], ...(picked ? { selection: picked } : {}) };
      setSelection(null);
      const reply: ChatMessage = { id: newId(), role: "assistant", content: "", mode: runMode, status: "streaming", steps: [] };
      const prior = messagesRef.current.filter((m) => m.status === "done" && (m.content || m.applied || m.ui?.length));
      setMessages((list) => [...list, user, reply]);
      setBusy(true);

      const controller = new AbortController();
      abortRef.current = controller;
      const ops: AgentOp[] = [];

      try {
        const turns = [...prior, user].slice(-30);
        // Follow-ups still see earlier selections; images go to the newest first, up to the limit.
        let room = SELECTION_IMAGE_LIMIT;
        const pictures = new Map<string, string[]>();
        for (const m of [...turns].reverse()) {
          const images = m.selection?.images.slice(0, room) ?? [];
          room -= images.length;
          pictures.set(m.id, images);
        }
        const history = turns.map((m) => ({
          role: m.role,
          ...(m.selection ? { selection: { text: m.selection.text, images: pictures.get(m.id) ?? [] } } : {}),
          content: [
            m.content || "",
            m.applied ? `[Applied ${m.applied.count} change${m.applied.count === 1 ? "" : "s"} to the notebook.]` : "",
            ...(m.ui ?? []).map(describeUI),
          ]
            .filter(Boolean)
            .join("\n\n"),
        }));
        const browserField = browserRef.current ? { browserSessionId: browserRef.current } : {};
        const body: AgentRequest | Record<string, unknown> = getContext
          ? {
              mode: runMode,
              model,
              // The page is read now, so every message sees the latest content.
              context: getContext(),
              documents,
              ...browserField,
              messages: history,
            }
          : { model, messages: history, ...browserField, ...extraBody?.() };
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          const err = (await res.json().catch(() => null)) as { error?: string; limit?: string } | null;
          // Out of AI uses on the user's plan: pause AI in the UI and offer an upgrade.
          if (res.status === 402 && err?.limit === "ai") {
            markAiExhausted();
            openUpgrade("ai");
          }
          throw new Error(err?.error ?? `The agent is unavailable (${res.status}).`);
        }
        noteAiUse();

        for await (const event of readEvents(res.body)) {
          if (event.t === "text") patch(reply.id, (m) => ({ ...m, content: m.content + event.v }));
          else if (event.t === "tool") patch(reply.id, (m) => (m.steps.at(-1) === event.label ? m : { ...m, steps: [...m.steps, event.label] }));
          else if (event.t === "op") {
            // A streaming diagram sends growing versions of itself under one id: replace, don't add.
            const op = event.op;
            const at = op.op === "diagram" || op.op === "sketchnote" || op.op === "illustration" ? ops.findIndex((o) => o.op === op.op && o.id === op.id) : -1;
            if (at >= 0) ops[at] = op;
            else ops.push(op);
            previewOps?.([...ops], reply.id);
          } else if (event.t === "drop") {
            const at = ops.findIndex((o) => "id" in o && o.id === event.id);
            if (at >= 0) {
              ops.splice(at, 1);
              previewOps?.([...ops], reply.id);
            }
          }
          else if (event.t === "browser") {
            const { sessionId, liveUrl } = event;
            // A later reply continuing in the same browser takes over its live view.
            setMessages((list) =>
              list.map((m) =>
                m.id === reply.id
                  ? { ...m, browser: { pages: 0, ...m.browser, sessionId, liveUrl, status: "live", takeover: null } }
                  : m.browser?.sessionId === sessionId && m.browser.status === "live"
                    ? { ...m, browser: { ...m.browser, status: "moved", action: undefined } }
                    : m,
              ),
            );
            setBrowser(sessionId);
          } else if (event.t === "browser_action") {
            const label = event.label;
            patch(reply.id, (m) => ({
              ...m,
              browser: m.browser ? { ...m.browser, action: label } : { sessionId: "", liveUrl: "", status: "starting", pages: 0, action: label },
            }));
          } else if (event.t === "browser_page") {
            const { url, title } = event;
            patch(reply.id, (m) => (m.browser ? { ...m, browser: { ...m.browser, url, title, pages: m.browser.pages + 1 } } : m));
          } else if (event.t === "browser_takeover") {
            const takeover = { reason: event.reason, kind: event.kind };
            patch(reply.id, (m) => (m.browser ? { ...m, browser: { ...m.browser, takeover, action: undefined } } : m));
          } else if (event.t === "browser_closed") {
            const id = browserRef.current;
            patch(reply.id, (m) => (m.browser ? { ...m, browser: { ...m.browser, status: "closed", action: undefined } } : m));
            if (id) {
              markClosed(id);
              setBrowser(null);
            }
          } else if (event.t === "plan") {
            const { steps, current } = event;
            patch(reply.id, (m) => {
              if (steps.length) return { ...m, plan: { steps, current: current ?? 1 } };
              return m.plan && current ? { ...m, plan: { ...m.plan, current: Math.max(m.plan.current, current) } } : m;
            });
          }
          else if (event.t === "ui") {
            const ui = event.ui;
            patch(reply.id, (m) => ({ ...m, ui: [...(m.ui ?? []), ui] }));
          } else if (event.t === "error") throw new Error(event.message);
        }

        const applied = ops.length ? applyOps(ops, reply.id) : null;
        patch(reply.id, (m) => ({
          ...m,
          content: m.content.trim(),
          status: "done",
          applied,
          browser: m.browser?.status === "starting" ? null : m.browser ? { ...m.browser, action: undefined } : m.browser,
        }));
      } catch (err) {
        // A stopped run's browser is closed, unless it was stopped so the user can take over.
        const handoff = handoffRef.current;
        handoffRef.current = false;
        patch(reply.id, (m) => ({ ...m, browser: m.browser?.status === "starting" ? null : m.browser ? { ...m.browser, action: undefined } : m.browser }));
        if (!handoff) closeBrowser();
        if (controller.signal.aborted) {
          // Changes from a stopped run are still offered for review.
          const applied = ops.length ? applyOps(ops, reply.id) : null;
          patch(reply.id, (m) => ({ ...m, content: m.content.trim(), status: "done", applied }));
        } else {
          const message = err instanceof Error ? err.message : "Something went wrong.";
          // Whatever was already drawn stays up for Keep or Discard.
          const applied = ops.length ? applyOps(ops, reply.id) : null;
          patch(reply.id, (m) => ({ ...m, status: "error", error: message, applied }));
        }
      } finally {
        abortRef.current = null;
        setBusy(false);
      }
    },
    [setSelection, mode, model, documents, endpoint, getContext, extraBody, applyOps, previewOps, closeBrowser, noteAiUse, markAiExhausted, openUpgrade],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  /** The user takes over the live browser; a running task pauses so they don't fight over it. */
  const takeControl = useCallback(() => {
    if (!browserRef.current) return;
    if (abortRef.current) {
      handoffRef.current = true;
      abortRef.current.abort();
    }
    setControlling(true);
    postBrowser(browserRef.current, "touch");
  }, []);

  const releaseControl = useCallback(() => setControlling(false), []);

  /** The user is done in the browser (signed in, solved a check): the agent picks up from there. */
  const continueTask = useCallback(() => {
    setControlling(false);
    void send(CONTINUE_MESSAGE);
  }, [send]);

  // Keep the session alive while the user drives it.
  useEffect(() => {
    if (!controlling || !browserId) return;
    const timer = setInterval(() => postBrowser(browserId, "touch"), HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [controlling, browserId]);

  // Close a browser nobody is using: no run in progress and the user not in control.
  useEffect(() => {
    if (!browserId || busy || controlling) return;
    const timer = setTimeout(() => closeBrowser(), BROWSER_IDLE_MS);
    return () => clearTimeout(timer);
  }, [browserId, busy, controlling, closeBrowser]);

  // Leaving the notebook (or closing the panel) ends the session.
  useEffect(() => {
    const onHide = () => closeBrowser(true);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      closeBrowser(true);
    };
  }, [closeBrowser]);

  const attach = useCallback(
    async (file: File): Promise<string | null> => {
      if (file.size > DOCUMENT_LIMIT_BYTES) return "Documents must be 5 MB or smaller.";
      if (documents.length >= MAX_DOCUMENTS) return `You can attach up to ${MAX_DOCUMENTS} documents.`;
      setUploading(file.name);
      try {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/agent/document", { method: "POST", body: form });
        const data = (await res.json().catch(() => null)) as (AgentDocument & { error?: string }) | null;
        if (!res.ok || !data || data.error) return data?.error ?? "Couldn't read that document.";
        setDocuments((d) => [...d, data]);
        return null;
      } catch {
        return "Check your connection and try again.";
      } finally {
        setUploading(null);
      }
    },
    [documents.length],
  );

  /**
   * Attaches page content to the next message, replacing any already attached.
   * Resolves to a message for the user when some or all of it couldn't be read.
   */
  const attachSelection = useCallback(
    async (label: string, load: () => Promise<CapturedSelection>): Promise<string | null> => {
      const id = newId();
      setMode("chat");
      setSelection({ id, label, loading: true, text: "", images: [] });
      try {
        const got = await load();
        // Removed or replaced while it was being read.
        if (selectionRef.current?.id !== id) return null;
        const fresh = got.documents.filter((d) => !documents.some((x) => x.id === d.id));
        const fits = fresh.slice(0, Math.max(0, MAX_DOCUMENTS - documents.length));
        if (fits.length) setDocuments((list) => [...list, ...fits]);
        setSelection({ id, label, loading: false, text: got.text, images: got.images });
        return got.problems[0] ?? (fits.length < fresh.length ? `You can attach up to ${MAX_DOCUMENTS} documents. Remove one and try again.` : null);
      } catch (err) {
        if (selectionRef.current?.id !== id) return null;
        setSelection(null);
        return err instanceof Error ? err.message : "The selection couldn't be read.";
      }
    },
    [documents, setSelection],
  );
  const removeSelection = useCallback(() => setSelection(null), [setSelection]);

  /** Records Keep/Discard on the reply whose run it was. */
  const markRun = useCallback((tag: string, outcome: "kept" | "discarded") => {
    setMessages((list) => list.map((m) => (m.applied?.tag === tag ? { ...m, applied: { ...m.applied, outcome } } : m)));
  }, []);

  /** Records what the user did with a UI block (confirmed a form, answered a question…). */
  const setUIState = useCallback((messageId: string, uiId: string, state: UIState) => {
    setMessages((list) =>
      list.map((m) => (m.id === messageId && m.ui ? { ...m, ui: m.ui.map((u) => (u.id === uiId ? { ...u, state } : u)) } : m)),
    );
  }, []);

  const removeDocument = useCallback((id: string) => setDocuments((d) => d.filter((x) => x.id !== id)), []);

  const clear = useCallback(() => {
    abortRef.current?.abort();
    closeBrowser();
    setMessages([]);
    setSelection(null);
  }, [closeBrowser, setSelection]);

  return {
    messages,
    documents,
    uploading,
    mode,
    setMode,
    model,
    setModel,
    busy,
    send,
    stop,
    attach,
    selection,
    attachSelection,
    removeSelection,
    removeDocument,
    clear,
    markRun,
    setUIState,
    browserId,
    controlling,
    takeControl,
    releaseControl,
    continueTask,
    closeBrowser,
  };
}

export type AgentChat = ReturnType<typeof useAgentChat>;
