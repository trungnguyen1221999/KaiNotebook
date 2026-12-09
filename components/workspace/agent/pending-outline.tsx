"use client";

import { useLayoutEffect, useState } from "react";

import { useWorkspace } from "@/components/workspace/workspace-context";
import { bounds, type PageElement } from "@/lib/notebooks/elements";

type Box = { x: number; y: number; w: number; h: number };

/**
 * Dashed outlines around agent-made elements on one page, with Keep and
 * Discard on the group. Rendered inside the page surface, in page pixels.
 */
export function PendingOutline({ elements, zoom }: { elements: PageElement[]; zoom: number }) {
  const ws = useWorkspace();
  const [boxes, setBoxes] = useState<Box[]>([]);

  useLayoutEffect(() => {
    const measure = () =>
      setBoxes(
        elements.map((el) => {
          const b = bounds(el);
          const node = ws.nodeOf(el.id);
          return node ? { x: b.x, y: b.y, w: Math.max(node.offsetWidth, b.w), h: Math.max(node.offsetHeight, b.h, 1) } : b;
        }),
      );
    measure();
    const ro = new ResizeObserver(measure);
    for (const el of elements) {
      const node = ws.nodeOf(el.id);
      if (node) ro.observe(node);
    }
    return () => ro.disconnect();
  }, [elements, ws]);

  if (!boxes.length) return null;
  const s = 1 / zoom;
  const pad = 6;
  const group = {
    x: Math.min(...boxes.map((b) => b.x)) - pad * 2,
    y: Math.min(...boxes.map((b) => b.y)) - pad * 2,
    r: Math.max(...boxes.map((b) => b.x + b.w)) + pad * 2,
    b: Math.max(...boxes.map((b) => b.y + b.h)) + pad * 2,
  };

  const above = group.y > 48 * s;

  return (
    <>
      <div className="pointer-events-none absolute inset-0 z-[5]" aria-hidden>
        {boxes.map((b, i) => (
          <div
            key={i}
            className="absolute rounded-md border-brand-accent/70 bg-brand-accent/[0.04]"
            style={{ left: b.x - pad, top: b.y - pad, width: b.w + pad * 2, height: b.h + pad * 2, borderWidth: 1.5 * s, borderStyle: "dashed" }}
          />
        ))}
        <div
          className="absolute rounded-xl border-brand-accent/40"
          style={{ left: group.x, top: group.y, width: group.r - group.x, height: group.b - group.y, borderWidth: s }}
        />
      </div>
      <div
        className="absolute z-[6] flex items-center gap-1 rounded-lg border bg-background/95 p-1 shadow-md backdrop-blur"
        style={{
          right: Math.max(8, 816 - group.r),
          // Above the group when there's room, otherwise just inside its top edge.
          top: above ? group.y - 4 * s : Math.max(8, group.y) + 4 * s,
          transformOrigin: above ? "bottom right" : "top right",
          transform: `${above ? "translateY(-100%) " : ""}scale(${s})`,
        }}
        // Keep the page's pointer handling (select, marquee) out of these buttons.
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <span className="px-1.5 text-[11px] font-medium text-brand-accent">AI preview</span>
        <button
          type="button"
          onClick={() => ws.discardAgentRun()}
          className="h-6 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          Discard
        </button>
        <button
          type="button"
          onClick={() => ws.keepAgentRun()}
          className="h-6 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/80"
        >
          Keep
        </button>
      </div>
    </>
  );
}
