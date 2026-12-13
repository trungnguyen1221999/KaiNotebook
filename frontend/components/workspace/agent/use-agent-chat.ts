"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useBilling } from "@/components/billing/billing-provider";
import type { CapturedSelection } from "@/components/workspace/ai-cursor/capture-selection";
import { newId } from "@/components/workspace/element-factory";
import {
  DOCUMENT_LIMIT_BYTES,
  SELECTION_IMAGE_LIMIT,
  type AgentDocument,
  type AgentEvent,
  type AgentMode,
  type AgentOp,
  type SelectionContent,
} from "@/lib/agent/protocol";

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
  /** Page content the user attached to this message. */
  selection?: ChatSelection;
  /** Write-mode changes the run applied. */
  applied?: { tag: string; count: number; outcome?: "kept" | "discarded" } | null;
};

const MAX_DOCUMENTS = 3;

type Options = {
  /** Which page of which notebook the chat is about, read fresh before each request. The backend reads the page itself. */
  getTarget: () => { notebookId: string; pageId: string };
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

export function useAgentChat({ getTarget, applyOps: applyOpsOption, previewOps }: Options) {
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
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  });

  const patch = (id: string, fn: (m: ChatMessage) => ChatMessage) => setMessages((list) => list.map((m) => (m.id === id ? fn(m) : m)));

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
      const prior = messagesRef.current.filter((m) => m.status === "done" && (m.content || m.applied));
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
          content: [m.content || "", m.applied ? `[Applied ${m.applied.count} change${m.applied.count === 1 ? "" : "s"} to the notebook.]` : ""]
            .filter(Boolean)
            .join("\n\n"),
        }));
        // The backend reads the page itself, so only say which one.
        const res = await fetch("/api/agent", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode: runMode, ...getTarget(), documents, messages: history }),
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
            ops.push(event.op);
            previewOps?.([...ops], reply.id);
          } else if (event.t === "error") throw new Error(event.message);
        }

        const applied = ops.length ? applyOps(ops, reply.id) : null;
        patch(reply.id, (m) => ({ ...m, content: m.content.trim(), status: "done", applied }));
      } catch (err) {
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
    [setSelection, mode, documents, getTarget, applyOps, previewOps, noteAiUse, markAiExhausted, openUpgrade],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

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

  const removeDocument = useCallback((id: string) => setDocuments((d) => d.filter((x) => x.id !== id)), []);

  const clear = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
    setSelection(null);
  }, [setSelection]);

  return {
    messages,
    documents,
    uploading,
    mode,
    setMode,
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
  };
}

export type AgentChat = ReturnType<typeof useAgentChat>;
