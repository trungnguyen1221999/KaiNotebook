"use client";

import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";

import { ElementView } from "@/components/workspace/elements/element-view";
import { PAGE_HEIGHT, PAGE_WIDTH, PageSurface } from "@/components/workspace/page-surface";
import type { NotebookPage, PageElement } from "@/lib/notebooks/elements";
import { cn } from "@/lib/utils";

/**
 * A live, read-only miniature of a page: the same surface and elements the
 * canvas draws, rendered at full page size and scaled down to fit the width.
 */
export const PageThumbnail = memo(function PageThumbnail({
  page,
  elements,
  className,
}: {
  page: NotebookPage;
  elements: PageElement[];
  className?: string;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const sorted = useMemo(() => [...elements].sort((a, b) => a.z - b.z), [elements]);

  useLayoutEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const measure = () => setScale(node.clientWidth / PAGE_WIDTH);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={frameRef}
      aria-hidden
      inert
      className={cn("pointer-events-none relative w-full min-w-0 overflow-hidden bg-white contain-[size] dark:bg-zinc-900", className)}
      style={{ aspectRatio: `${PAGE_WIDTH} / ${PAGE_HEIGHT}` }}
    >
      {scale > 0 && (
        <PageSurface template={page.template} slots={page.slots} className="origin-top-left" style={{ transform: `scale(${scale})` }}>
          {sorted.map((el) => (
            <ElementView key={el.id} el={el} selected={false} editing={false} handles={false} zoom={1} preview />
          ))}
        </PageSurface>
      )}
    </div>
  );
});
