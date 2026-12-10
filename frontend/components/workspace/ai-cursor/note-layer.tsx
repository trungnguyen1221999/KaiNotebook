"use client";

import { useLayoutEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { AiMagicIcon } from "@hugeicons/core-free-icons";

import { linkBetween, unionRect, type PendingNote } from "@/components/workspace/ai-cursor/notes";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { bounds, type PageElement } from "@/lib/notebooks/elements";

type Line = { id: string; x1: number; y1: number; x2: number; y2: number };

/** Dashed lines from quick notes to what they explain. Sits under the page's elements. */
export function NoteLinks({ elements }: { elements: PageElement[] }) {
  const ws = useWorkspace();
  const [lines, setLines] = useState<Line[]>([]);

  useLayoutEffect(() => {
    const byId = new Map(elements.map((el) => [el.id, el]));
    const notes = elements.flatMap((el) => {
      const ids = el.type === "sticky" ? el.data.note?.for : undefined;
      const anchors = ids?.flatMap((id) => byId.get(id) ?? []) ?? [];
      return anchors.length ? [{ el, anchors }] : [];
    });
    const measure = () => {
      const box = (el: PageElement) => {
        const b = bounds(el);
        const node = ws.nodeOf(el.id);
        return node ? { x: b.x, y: b.y, w: Math.max(node.offsetWidth, b.w), h: Math.max(node.offsetHeight, b.h, 1) } : b;
      };
      const next = notes.flatMap(({ el, anchors }) => {
        const line = linkBetween(unionRect(anchors.map(box)), box(el));
        return line ? [{ id: el.id, ...line }] : [];
      });
      setLines((prev) => (next.length || prev.length ? next : prev));
    };
    measure();
    if (!notes.length) return;
    // Typing changes heights without changing positions.
    const ro = new ResizeObserver(measure);
    for (const { el, anchors } of notes) {
      for (const x of [el, ...anchors]) {
        const node = ws.nodeOf(x.id);
        if (node) ro.observe(node);
      }
    }
    return () => ro.disconnect();
  }, [elements, ws]);

  if (!lines.length) return null;
  return (
    <svg className="pointer-events-none absolute inset-0 size-full overflow-visible text-brand-accent" aria-hidden>
      {lines.map((l) => (
        <g key={l.id}>
          <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="currentColor" strokeWidth={1.5} strokeDasharray="4 3" strokeLinecap="round" />
          <circle cx={l.x1} cy={l.y1} r={3} fill="currentColor" />
        </g>
      ))}
    </svg>
  );
}

/** Placeholders for notes the AI is still writing. */
export function PendingNotes({ notes }: { notes: PendingNote[] }) {
  return notes.map((n) => (
    <div
      key={n.id}
      role="status"
      className="pointer-events-none absolute z-[4] flex flex-col gap-2 rounded-lg border border-dashed border-brand-accent/70 bg-brand-accent/10 p-3 shadow-sm"
      style={{ left: n.rect.x, top: n.rect.y, width: n.rect.w }}
    >
      <span className="flex items-center gap-1.5 text-[11px] font-semibold text-brand-accent">
        <HugeiconsIcon icon={AiMagicIcon} size={13} strokeWidth={2} className="animate-pulse" />
        Explaining…
      </span>
      {["w-full", "w-11/12", "w-2/3"].map((w) => (
        <span key={w} className={`h-2.5 animate-pulse rounded-full bg-brand-accent/40 ${w}`} />
      ))}
    </div>
  ));
}
