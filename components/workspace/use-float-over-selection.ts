"use client";

import { useLayoutEffect } from "react";

import { useWorkspace } from "@/components/workspace/workspace-context";
import type { PageElement } from "@/lib/notebooks/elements";

const GAP = 12;

/** Keeps a fixed toolbar just above the selected elements (below when there's no room), in screen space. */
export function useFloatOverSelection(
  ref: React.RefObject<HTMLElement | null>,
  elements: PageElement[],
  scrollEl: React.RefObject<HTMLElement | null>,
) {
  const ws = useWorkspace();
  const key = elements.map((el) => el.id).join(",");

  // Position imperatively after every render and on scroll/resize, without re-rendering.
  useLayoutEffect(() => {
    const bar = ref.current;
    const scroller = scrollEl.current;
    if (!bar || !scroller) return;
    const place = () => {
      const rects = key
        .split(",")
        .map((id) => ws.nodeOf(id)?.getBoundingClientRect())
        .filter((r): r is DOMRect => !!r);
      if (!rects.length) return;
      const top = Math.min(...rects.map((r) => r.top));
      const bottom = Math.max(...rects.map((r) => r.bottom));
      const left = Math.min(...rects.map((r) => r.left));
      const right = Math.max(...rects.map((r) => r.right));
      const view = scroller.getBoundingClientRect();
      const { width, height } = bar.getBoundingClientRect();
      let y = top - height - GAP;
      if (y < view.top + 8) y = Math.min(bottom + GAP, view.bottom - height - 8);
      const x = Math.min(Math.max((left + right) / 2 - width / 2, view.left + 8), view.right - width - 8);
      const hidden = bottom < view.top || top > view.bottom;
      bar.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(y, view.top + 8))}px)`;
      bar.style.visibility = hidden ? "hidden" : "visible";
    };
    place();
    scroller.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      scroller.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  });
}
