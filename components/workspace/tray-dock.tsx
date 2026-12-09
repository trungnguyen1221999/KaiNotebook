"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

/** Where the drawing tray sits over the canvas. */
export type TrayDockSide = "bottom" | "left" | "right";

/** Props for the tray's grip; spread onto the handle element. */
export type DockHandleProps = {
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void;
  dragging: boolean;
};

const DOCK_KEY = "notebook:tray-dock";
const DRAG_THRESHOLD = 4;
// Side docking needs room for a tall tray; smaller viewports always dock at the bottom.
const SIDE_DOCK_QUERY = "(min-width: 640px) and (min-height: 680px)";

const isSide = (v: unknown): v is TrayDockSide => v === "bottom" || v === "left" || v === "right";

type Drag = {
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
};

/**
 * Positions the drawing tray along the bottom, left or right edge of the
 * canvas area. Dragging the tray's grip shows the drop areas; releasing over
 * one docks the tray there, anywhere else returns it. The choice is remembered.
 */
export function TrayDock({ children }: { children: (dock: TrayDockSide, handle: DockHandleProps) => React.ReactNode }) {
  const [preferred, setPreferred] = useState<TrayDockSide>("bottom");
  const sideAllowed = useMediaQuery(SIDE_DOCK_QUERY);
  const dock: TrayDockSide = sideAllowed ? preferred : "bottom";

  const areaRef = useRef<HTMLDivElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [offset, setOffset] = useState<{ x: number; y: number } | null>(null);
  const [target, setTarget] = useState<TrayDockSide | null>(null);
  // The pointer listeners outlive the render that attached them, so they read the target from here.
  const targetRef = useRef<TrayDockSide | null>(null);
  // The tray's on-screen centre when it was dropped, to glide it into its new spot.
  const flipFrom = useRef<{ x: number; y: number } | null>(null);

  // Restore after mount so the server render and first client render match.
  useEffect(() => {
    let saved: unknown = null;
    try {
      saved = window.localStorage.getItem(DOCK_KEY);
    } catch {
      // Storage blocked: keep the default.
    }
    if (!isSide(saved) || saved === "bottom") return;
    const frame = requestAnimationFrame(() => setPreferred(saved));
    return () => cancelAnimationFrame(frame);
  }, []);

  const commit = useCallback((next: TrayDockSide) => {
    setPreferred(next);
    try {
      window.localStorage.setItem(DOCK_KEY, next);
    } catch {
      // Not persisted this time; the position still applies for this session.
    }
  }, []);

  useLayoutEffect(() => {
    const from = flipFrom.current;
    const el = trayRef.current;
    flipFrom.current = null;
    if (!from || !el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    const dx = from.x - (r.left + r.width / 2);
    const dy = from.y - (r.top + r.height / 2);
    el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(0.92)`, opacity: 0.6 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 260, easing: "cubic-bezier(0.34, 1.3, 0.64, 1)" },
    );
  }, [dock, offset]);

  const zoneAt = (x: number, y: number): TrayDockSide | null => {
    const area = areaRef.current?.getBoundingClientRect();
    if (!area) return null;
    const side = Math.max(120, area.width * 0.2);
    if (sideAllowed && x < area.left + side) return "left";
    if (sideAllowed && x > area.right - side) return "right";
    if (y > area.bottom - 180) return "bottom";
    return null;
  };

  const end = (drop: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) {
      const r = trayRef.current?.getBoundingClientRect();
      if (r) flipFrom.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const next = targetRef.current;
      if (drop && next && next !== dock) commit(next);
    }
    targetRef.current = null;
    setOffset(null);
    setTarget(null);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    const el = e.currentTarget;

    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d || ev.pointerId !== d.pointerId) return;
      const x = ev.clientX - d.startX;
      const y = ev.clientY - d.startY;
      if (!d.moved && Math.hypot(x, y) < DRAG_THRESHOLD) return;
      d.moved = true;
      setOffset({ x, y });
      targetRef.current = zoneAt(ev.clientX, ev.clientY);
      setTarget(targetRef.current);
    };
    const up = (ev: PointerEvent) => {
      if (drag.current && ev.pointerId !== drag.current.pointerId) return;
      cleanup();
      end(ev.type === "pointerup");
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      cleanup();
      end(false);
    };
    const cleanup = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      window.removeEventListener("keydown", key, true);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    window.addEventListener("keydown", key, true);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const next: TrayDockSide | null = e.key === "ArrowLeft" ? "left" : e.key === "ArrowRight" ? "right" : e.key === "ArrowDown" ? "bottom" : null;
    if (!next) return;
    e.preventDefault();
    if (next !== "bottom" && !sideAllowed) return;
    if (next !== dock) commit(next);
  };

  const dragging = !!offset;

  return (
    <div ref={areaRef} className="pointer-events-none absolute inset-0 z-20">
      {dragging && (
        <>
          {sideAllowed && <DropZone side="left" active={target === "left"} current={dock === "left"} />}
          {sideAllowed && <DropZone side="right" active={target === "right"} current={dock === "right"} />}
          <DropZone side="bottom" active={target === "bottom"} current={dock === "bottom"} />
        </>
      )}
      <div
        className={cn(
          "absolute flex",
          dock === "bottom" && "inset-x-0 bottom-4 justify-center px-4 sm:bottom-5",
          dock === "left" && "inset-y-0 left-4 items-center py-4",
          dock === "right" && "inset-y-0 right-4 items-center py-4",
        )}
      >
        <div
          ref={trayRef}
          className={cn(dragging && "z-10 cursor-grabbing opacity-95 drop-shadow-2xl")}
          style={offset ? { transform: `translate(${offset.x}px, ${offset.y}px)` } : undefined}
        >
          <DockSlot render={children} dock={dock} onPointerDown={onPointerDown} onKeyDown={onKeyDown} dragging={dragging} />
        </div>
      </div>
    </div>
  );
}

/** Calls the render prop from its own component, so the handlers reach it as props rather than during the dock's render. */
function DockSlot({
  render,
  dock,
  ...handle
}: DockHandleProps & {
  dock: TrayDockSide;
  render: (dock: TrayDockSide, handle: DockHandleProps) => React.ReactNode;
}) {
  return render(dock, handle);
}

function DropZone({ side, active, current }: { side: TrayDockSide; active: boolean; current: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        "absolute rounded-3xl border-2 border-dashed transition-[background-color,border-color,opacity] duration-150 animate-in fade-in-0",
        side === "left" && "inset-y-4 left-3 w-24",
        side === "right" && "inset-y-4 right-3 w-24",
        side === "bottom" && "inset-x-32 bottom-3 h-24",
        active
          ? "border-brand-accent/70 bg-brand-accent/10"
          : current
            ? "border-foreground/15 bg-foreground/[0.02]"
            : "border-foreground/20 bg-foreground/[0.03] opacity-80",
      )}
    >
      <span
        className={cn(
          "absolute text-[11px] font-medium tracking-wide text-muted-foreground uppercase",
          side === "bottom" ? "bottom-1.5 left-1/2 -translate-x-1/2" : "top-3 left-1/2 -translate-x-1/2 whitespace-nowrap",
          active && "text-brand-accent",
        )}
      >
        {side === "bottom" ? "Bottom" : side === "left" ? "Left" : "Right"}
      </span>
    </div>
  );
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, [query]);
  return matches;
}
