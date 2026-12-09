"use client";

import { useCallback, useMemo, useState } from "react";

import { useBilling } from "@/components/billing/billing-provider";
import { toast } from "@/components/ui/toast";
import type { AgentChat } from "@/components/workspace/agent/use-agent-chat";
import { captureSelection, selectionLabel } from "@/components/workspace/ai-cursor/capture-selection";
import { NOTE_WIDTH, noteData, noteHeight, placeNote, type PendingNote } from "@/components/workspace/ai-cursor/notes";
import { makeElement, newId, occupiedRects, type Rect } from "@/components/workspace/element-factory";
import { addElements, topZ } from "@/components/workspace/use-notebook-doc";
import type { WorkspaceApi } from "@/components/workspace/workspace-context";
import { EXPLAIN_DOCUMENT_CHARS, type ExplainRequest } from "@/lib/agent/protocol";
import { aiExhausted } from "@/lib/billing/plans";
import { bounds, type PageElement } from "@/lib/notebooks/elements";

type Options = {
  api: WorkspaceApi;
  measure: (el: PageElement) => Rect | null;
  attachSelection: AgentChat["attachSelection"];
  openAgent: () => void;
  /** True while the agent is drawing on the page; it would overwrite changes made meanwhile. */
  pageBusy: () => boolean;
};

const PLACEHOLDER_HEIGHT = 110;

/** The AI cursor's actions: explain the selection in a note beside it, or ask the agent about it. */
export function useAiCursor({ api, measure, attachSelection, openAgent, pageBusy }: Options) {
  const billing = useBilling();
  const [pending, setPending] = useState<PendingNote[]>([]);

  const selected = useCallback(() => {
    const { doc, selection } = api.getState();
    const ids = new Set(selection);
    return { doc, els: doc.elements.filter((el) => ids.has(el.id)) };
  }, [api]);

  const env = useMemo(() => ({ measure, nodeOf: api.nodeOf }), [measure, api]);

  const explain = useCallback(async () => {
    const { doc, els } = selected();
    if (!els.length) return;
    if (aiExhausted(billing.entitlements)) return billing.openUpgrade("ai");

    const id = newId();
    const pageId = els.at(-1)!.pageId;
    const ids = els.filter((el) => el.pageId === pageId).map((el) => el.id);

    /** Finds room beside the selection as it is now; null when it has been deleted. */
    const spot = (h: number, others: PendingNote[]): Rect | null => {
      const now = api.getState().doc;
      const anchors = now.elements.filter((el) => ids.includes(el.id)).map((el) => measure(el) ?? bounds(el));
      if (!anchors.length || !now.pages.some((p) => p.id === pageId)) return null;
      const taken = [...occupiedRects(now, pageId, measure, new Set(ids)), ...others.filter((n) => n.pageId === pageId && n.id !== id).map((n) => n.rect)];
      return placeNote(anchors, taken, { w: NOTE_WIDTH, h });
    };

    setPending((list) => {
      const rect = spot(PLACEHOLDER_HEIGHT, list);
      return rect && !list.some((n) => n.id === id) ? [...list, { id, pageId, rect }] : list;
    });
    api.select([]);

    try {
      const captured = await captureSelection(doc, els, env);
      if (captured.problems.length) toast.add({ title: "Some of the selection couldn't be read", description: captured.problems[0] });
      const body: ExplainRequest = {
        selection: { text: captured.text, images: captured.images },
        documents: captured.documents.map((d) => ({ name: d.name, text: d.text.slice(0, EXPLAIN_DOCUMENT_CHARS) })),
      };
      const res = await fetch("/api/agent/explain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => null)) as { text?: string; error?: string; limit?: string } | null;
      if (res.status === 402 && data?.limit === "ai") {
        billing.markAiExhausted();
        billing.openUpgrade("ai");
        return;
      }
      if (!res.ok || !data?.text) throw new Error(data?.error ?? "Please try again.");
      billing.noteAiUse();

      while (pageBusy()) await new Promise((r) => setTimeout(r, 300));
      const note = noteData(data.text, ids);
      const h = noteHeight(note);
      const rect = spot(h, []);
      if (!rect) return;
      const el = makeElement("sticky", pageId, rect, note, 0, { w: NOTE_WIDTH, h });
      // Not selected: the user may already be working on something else.
      api.update((d) => addElements(d, [{ ...el, z: topZ(d, pageId) }]));
    } catch (err) {
      const offline = err instanceof TypeError;
      toast.add({ title: "Couldn't explain that", description: offline ? "Check your connection and try again." : (err as Error).message, type: "error" });
    } finally {
      setPending((list) => list.filter((n) => n.id !== id));
    }
  }, [api, billing, env, measure, pageBusy, selected]);

  const ask = useCallback(() => {
    const { doc, els } = selected();
    if (!els.length) return;
    openAgent();
    void attachSelection(selectionLabel(els), () => captureSelection(doc, els, env)).then((problem) => {
      if (problem) toast.add({ title: "Some of the selection couldn't be attached", description: problem, type: "error" });
    });
    api.select([]);
  }, [api, attachSelection, env, openAgent, selected]);

  return { pendingNotes: pending, explain, ask };
}
