"use client";

import { memo, useMemo, useRef, useState } from "react";

import { PendingOutline } from "@/components/workspace/agent/pending-outline";
import { inkCluster, inkNear } from "@/components/workspace/ai-cursor/capture-selection";
import { NoteLinks, PendingNotes } from "@/components/workspace/ai-cursor/note-layer";
import { withAttachedNotes, type PendingNote } from "@/components/workspace/ai-cursor/notes";
import { DEFAULT_SIZE, EDITABLE, centredAt, makeElement, resizeMode } from "@/components/workspace/element-factory";
import { ElementView, ShapeBody } from "@/components/workspace/elements/element-view";
import { InkBody } from "@/components/workspace/elements/ink-body";
import { PAGE_HEIGHT, PAGE_WIDTH, PageSurface, type SlotEditor } from "@/components/workspace/page-surface";
import { addElements, mapElements, topZ } from "@/components/workspace/use-notebook-doc";
import { useWorkspace, type Point, type WorkspaceApi } from "@/components/workspace/workspace-context";
import type { WorkspaceTool } from "@/components/workspace/types";
import { bounds, type ElementOf, type InkTool, type NotebookPage, type PageElement } from "@/lib/notebooks/elements";
import { buildInk, eraseAt, inkShareInside, isInkTool, type InkStyle } from "@/lib/notebooks/ink";
import { cn } from "@/lib/utils";

type Overlay =
  | { kind: "marquee"; a: Point; b: Point }
  | { kind: "lasso"; points: Point[] }
  | { kind: "draft"; el: ElementOf<"shape"> }
  | { kind: "ink"; el: ElementOf<"ink"> }
  | { kind: "eraser"; p: Point; r: number };

type Props = {
  page: NotebookPage;
  active: boolean;
  zoom: number;
  tool: WorkspaceTool;
  elements: PageElement[];
  selection: ReadonlySet<string>;
  editingId: string | null;
  /** Agent-made elements on this page awaiting Keep or Discard. */
  pending?: PageElement[];
  /** Quick notes the AI is writing on this page. */
  pendingNotes?: PendingNote[];
};

const DRAG_THRESHOLD = 3;

/** Minimum width (and height, for freely resized types) while resizing. */
const MIN_W: Partial<Record<PageElement["type"], number>> = { text: 40, table: 160, code: 220, file: 200, link: 220, equation: 120, list: 120 };

/** Follows a pointer until release. */
function track(onMove: (e: PointerEvent) => void, onUp: (e: PointerEvent) => void) {
  const up = (e: PointerEvent) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    onUp(e);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
}

/** Size and position as rendered, which for auto-height elements differs from the stored h. */
function measured(ws: WorkspaceApi, el: PageElement) {
  const node = ws.nodeOf(el.id);
  const b = bounds(el);
  return node ? { x: b.x, y: b.y, w: Math.max(node.offsetWidth, b.w), h: Math.max(node.offsetHeight, 1) } : b;
}

function insidePolygon(p: Point, poly: Point[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** One notebook page: paper, elements, and all pointer interaction on it. */
export const PageCanvas = memo(function PageCanvas({ page, active, zoom, tool, elements, selection, editingId, pending, pendingNotes }: Props) {
  const ws = useWorkspace();
  const frameRef = useRef<HTMLDivElement>(null);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [dropping, setDropping] = useState(false);

  const sorted = useMemo(() => [...elements].sort((a, b) => a.z - b.z), [elements]);
  const single = selection.size === 1;

  // Template areas can be edited with the select tool only, so drawing and typing never touch them.
  const slotEditor = useMemo<SlotEditor | undefined>(
    () =>
      tool === "select"
        ? {
            rename: (key, label) => ws.renameSlot(page.id, key, label),
            remove: (key) => ws.removeSlot(page.id, key),
            move: (key, x, y) => ws.moveSlot(page.id, key, x, y),
          }
        : undefined,
    [tool, ws, page.id],
  );

  const toPage = (e: { clientX: number; clientY: number }): Point => {
    const r = frameRef.current!.getBoundingClientRect();
    const z = ws.getState().zoom;
    return { x: (e.clientX - r.left) / z, y: (e.clientY - r.top) / z };
  };

  /* ------------------------------- Gestures ------------------------------ */

  function startMove(start: Point, ids: string[]) {
    const { doc, zoom } = ws.getState();
    // Quick notes travel with what they explain.
    const moving = new Set(withAttachedNotes(doc, ids));
    const orig = new Map(doc.elements.filter((el) => moving.has(el.id)).map((el) => [el.id, { x: el.x, y: el.y }]));
    if (!orig.size) return;
    let moved = false;
    track(
      (e) => {
        const q = toPage(e);
        let dx = q.x - start.x;
        let dy = q.y - start.y;
        if (!moved) {
          if (Math.hypot(dx, dy) * zoom < DRAG_THRESHOLD) return;
          moved = true;
          ws.checkpoint();
        }
        if (e.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        ws.update(
          (d) =>
            mapElements(d, orig.keys(), (el) => {
              const o = orig.get(el.id)!;
              return { ...el, x: Math.round(o.x + dx), y: Math.round(o.y + dy) };
            }),
          { record: false },
        );
      },
      () => {},
    );
  }

  function startResize(start: Point, id: string, handle: string) {
    const { doc, zoom } = ws.getState();
    const el = doc.elements.find((x) => x.id === id);
    if (!el) return;
    const mode = resizeMode(el);
    const o = el.type === "sticky" ? { ...bounds(el), h: measured(ws, el).h } : bounds(el);
    const minW = MIN_W[el.type] ?? 24;
    const minH = 24;
    let moved = false;

    track(
      (e) => {
        const q = toPage(e);
        const dx = q.x - start.x;
        const dy = q.y - start.y;
        if (!moved) {
          if (Math.hypot(dx, dy) * zoom < DRAG_THRESHOLD) return;
          moved = true;
          ws.checkpoint();
        }

        if (mode === "line") {
          let end = handle === "end" ? { x: el.x + el.w + dx, y: el.y + el.h + dy } : { x: el.x + el.w, y: el.y + el.h };
          let begin = handle === "start" ? { x: el.x + dx, y: el.y + dy } : { x: el.x, y: el.y };
          if (e.shiftKey) {
            // Snap to 45° steps around the fixed end.
            const [fixed, moving] = handle === "end" ? [begin, end] : [end, begin];
            const len = Math.hypot(moving.x - fixed.x, moving.y - fixed.y);
            const angle = Math.round(Math.atan2(moving.y - fixed.y, moving.x - fixed.x) / (Math.PI / 4)) * (Math.PI / 4);
            const snapped = { x: fixed.x + len * Math.cos(angle), y: fixed.y + len * Math.sin(angle) };
            if (handle === "end") end = snapped;
            else begin = snapped;
          }
          ws.update(
            (d) =>
              mapElements(d, [id], (x) => ({
                ...x,
                x: Math.round(begin.x),
                y: Math.round(begin.y),
                w: Math.round(end.x - begin.x),
                h: Math.round(end.y - begin.y),
              })),
            { record: false },
          );
          return;
        }

        let w = o.w;
        let h = o.h;
        if (handle.includes("e")) w = o.w + dx;
        if (handle.includes("w")) w = o.w - dx;
        if (handle.includes("s")) h = o.h + dy;
        if (handle.includes("n")) h = o.h - dy;
        w = Math.max(minW, w);
        h = Math.max(minH, h);
        if (mode === "aspect" || (e.shiftKey && mode === "free" && handle.length === 2)) {
          const ratio = o.w / o.h || 1;
          if (Math.abs(w - o.w) / o.w > Math.abs(h - o.h) / o.h) h = w / ratio;
          else w = h * ratio;
        }
        if (mode === "width") h = el.h;
        const x = handle.includes("w") ? o.x + o.w - w : o.x;
        const y = mode !== "width" && handle.includes("n") ? o.y + o.h - h : o.y;
        ws.update(
          (d) => mapElements(d, [id], (x0) => ({ ...x0, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) })),
          { record: false },
        );
      },
      () => {},
    );
  }

  /** `onClick` runs when the pointer is released without dragging. */
  function startMarquee(start: Point, base: string[], onClick?: () => void) {
    const { doc, zoom } = ws.getState();
    let active = false;
    track(
      (e) => {
        const q = toPage(e);
        if (!active && Math.hypot(q.x - start.x, q.y - start.y) * zoom < DRAG_THRESHOLD) return;
        active = true;
        setOverlay({ kind: "marquee", a: start, b: q });
        const r = { x1: Math.min(start.x, q.x), y1: Math.min(start.y, q.y), x2: Math.max(start.x, q.x), y2: Math.max(start.y, q.y) };
        const hits = doc.elements
          .filter((el) => el.pageId === page.id)
          .filter((el) => {
            const m = measured(ws, el);
            return m.x <= r.x2 && m.x + m.w >= r.x1 && m.y <= r.y2 && m.y + m.h >= r.y1;
          })
          .map((el) => el.id);
        ws.select([...new Set([...base, ...hits])]);
      },
      (e) => {
        setOverlay(null);
        if (!active && e.type === "pointerup") onClick?.();
      },
    );
  }

  function startLasso(start: Point, base: string[]) {
    const points = [start];
    track(
      (e) => {
        const q = toPage(e);
        const last = points.at(-1)!;
        if (Math.hypot(q.x - last.x, q.y - last.y) < 3) return;
        points.push(q);
        setOverlay({ kind: "lasso", points: [...points] });
      },
      () => {
        setOverlay(null);
        if (points.length < 3) return;
        const { doc } = ws.getState();
        const hits = doc.elements
          .filter((el) => el.pageId === page.id)
          .filter((el) => {
            // Strokes are picked by how much of the line is inside, not their box's centre.
            if (el.type === "ink") return inkShareInside(el, (p) => insidePolygon(p, points)) >= 0.5;
            const m = measured(ws, el);
            return insidePolygon({ x: m.x + m.w / 2, y: m.y + m.h / 2 }, points);
          })
          .map((el) => el.id);
        ws.select([...new Set([...base, ...hits])]);
      },
    );
  }

  function startShape(start: Point) {
    const state = ws.getState();
    const kind = state.shapeKind;
    const line = kind === "line" || kind === "arrow";
    const base = makeElement("shape", page.id, start, { kind, color: state.ink, stroke: state.stroke, fill: false }, topZ(state.doc, page.id), {
      w: 0,
      h: 0,
    });
    let draft = base;
    let dragged = false;

    track(
      (e) => {
        const q = toPage(e);
        let dx = q.x - start.x;
        let dy = q.y - start.y;
        if (!dragged && Math.hypot(dx, dy) * state.zoom < DRAG_THRESHOLD) return;
        dragged = true;
        if (line) {
          if (e.shiftKey) {
            const len = Math.hypot(dx, dy);
            const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
            dx = len * Math.cos(angle);
            dy = len * Math.sin(angle);
          }
          draft = { ...base, w: Math.round(dx), h: Math.round(dy) };
        } else {
          if (e.shiftKey) {
            const side = Math.max(Math.abs(dx), Math.abs(dy));
            dx = Math.sign(dx || 1) * side;
            dy = Math.sign(dy || 1) * side;
          }
          draft = {
            ...base,
            x: Math.round(Math.min(start.x, start.x + dx)),
            y: Math.round(Math.min(start.y, start.y + dy)),
            w: Math.round(Math.abs(dx)),
            h: Math.round(Math.abs(dy)),
          };
        }
        setOverlay({ kind: "draft", el: draft });
      },
      () => {
        setOverlay(null);
        const tiny = line ? Math.hypot(draft.w, draft.h) < 8 : draft.w < 8 || draft.h < 8;
        if (tiny) {
          // A click places a default-sized shape.
          const size = line ? { w: 180, h: 0 } : DEFAULT_SIZE.shape;
          const at = line ? { x: Math.round(start.x - 90), y: Math.round(start.y) } : centredAt(start, size);
          draft = { ...base, ...at, ...size };
        }
        ws.create([draft]);
        ws.setTool("select");
      },
    );
  }

  /** Freehand stroke. Hold Shift for a straight line. */
  function startInk(start: Point, first: PointerEvent, tool: InkTool) {
    const state = ws.getState();
    const cfg = state.toolSettings[tool];
    const style: InkStyle = {
      tool,
      color: cfg.color,
      size: cfg.size,
      opacity: tool === "highlighter" ? state.toolSettings.highlighter.opacity : 1,
    };
    const z = topZ(state.doc, page.id);
    const realPressure = (e: PointerEvent) => e.pointerType === "pen" && e.pressure > 0;
    // Mice and fingers have no pressure; speed stands in for it (fast strokes run thinner).
    let simulated = 0.55;
    const pts: number[] = [start.x, start.y, realPressure(first) ? first.pressure : simulated];
    let straight = false;
    let frame = 0;

    const add = (e: PointerEvent) => {
      const q = toPage(e);
      const n = pts.length;
      const dist = Math.hypot(q.x - pts[n - 3], q.y - pts[n - 2]);
      if (dist < 0.6) return;
      let p: number;
      if (realPressure(e)) p = e.pressure;
      else {
        const target = 0.8 - Math.min((dist * state.zoom) / 26, 1) * 0.45;
        simulated += (target - simulated) * 0.3;
        p = simulated;
      }
      pts.push(q.x, q.y, p);
    };
    const current = () => (straight && pts.length > 3 ? [...pts.slice(0, 3), ...pts.slice(-3)] : pts);
    const paint = () => {
      frame = 0;
      setOverlay({ kind: "ink", el: buildInk(page.id, current(), style, z) });
    };
    paint();

    track(
      (e) => {
        const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        for (const ev of events.length ? events : [e]) add(ev);
        straight = e.shiftKey;
        if (!frame) frame = requestAnimationFrame(paint);
      },
      () => {
        cancelAnimationFrame(frame);
        setOverlay(null);
        const points = current();
        // Each stroke is one undo step. It isn't selected, so you can keep drawing.
        ws.update((d) => addElements(d, [buildInk(page.id, points, style, topZ(d, page.id), { simplify: true })]));
      },
    );
  }

  /** Erases whole strokes or just the ink under the eraser, as one undo step. */
  function startErase(start: Point) {
    const { mode, size } = ws.getState().toolSettings.eraser;
    const r = size / 2;
    let last = start;
    ws.checkpoint();

    const rub = (to: Point) => {
      // Fill in fast drags so the eraser doesn't skip over thin strokes.
      const steps = Math.max(1, Math.ceil(Math.hypot(to.x - last.x, to.y - last.y) / Math.max(2, r / 2)));
      const from = last;
      ws.update(
        (d) => {
          let next = d;
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            next = eraseAt(next, page.id, { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }, r, mode);
          }
          return next;
        },
        { record: false },
      );
      last = to;
    };
    ws.update((d) => eraseAt(d, page.id, start, r, mode), { record: false });
    setOverlay({ kind: "eraser", p: start, r });

    track(
      (e) => {
        const q = toPage(e);
        setOverlay({ kind: "eraser", p: q, r });
        rub(q);
      },
      () => ws.settle(),
    );
  }

  /* ------------------------------- Handlers ------------------------------ */

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    ws.setActivePage(page.id);
    const state = ws.getState();
    if (state.panning) return;

    const target = e.target as HTMLElement;
    const elId = target.closest<HTMLElement>("[data-el]")?.dataset.el ?? null;

    if (state.editingId) {
      if (elId === state.editingId) return;
      ws.endEdit();
    }

    // Drawing tools draw over anything on the page, including links and files.
    if (isInkTool(state.tool) || state.tool === "eraser") {
      e.preventDefault();
      if (!e.isPrimary) return;
      const p = toPage(e);
      if (state.tool === "eraser") startErase(p);
      else startInk(p, e.nativeEvent, state.tool);
      return;
    }

    // The AI cursor only picks things: it never moves them or presses their buttons.
    if (state.tool === "ai") {
      e.preventDefault();
      if (!e.isPrimary) return;
      const additive = e.shiftKey || e.metaKey || e.ctrlKey;
      const base = additive ? state.selection : [];
      const at = toPage(e);
      // Thin strokes are easy to miss, so a click close to handwriting counts.
      const id = elId ?? inkNear(state.doc, page.id, at);
      startMarquee(at, base, () => {
        const hit = id ? inkCluster(state.doc, id) : [];
        if (additive && hit.length && hit.every((id) => base.includes(id))) ws.select(base.filter((id) => !hit.includes(id)));
        else ws.select([...new Set([...base, ...hit])]);
      });
      return;
    }
    if (target.closest("[data-interactive]")) return;

    const p = toPage(e);
    const handle = target.closest<HTMLElement>("[data-handle]")?.dataset.handle;
    if (handle && elId) {
      e.preventDefault();
      startResize(p, elId, handle);
      return;
    }

    const el = elId ? state.doc.elements.find((x) => x.id === elId) : undefined;

    switch (state.tool) {
      case "text": {
        e.preventDefault();
        if (el?.type === "text") {
          ws.beginEdit(el.id);
          return;
        }
        const text = makeElement(
          "text",
          page.id,
          { x: Math.round(p.x - 4), y: Math.round(p.y - 14) },
          { text: "", color: state.ink, size: state.textSize },
          topZ(state.doc, page.id),
        );
        ws.create([text], { edit: true });
        ws.setTool("select");
        return;
      }
      case "sticky": {
        e.preventDefault();
        const size = DEFAULT_SIZE.sticky;
        ws.create([makeElement("sticky", page.id, centredAt(p, size), { text: "", color: state.stickyColor }, topZ(state.doc, page.id))], {
          edit: true,
        });
        ws.setTool("select");
        return;
      }
      case "shape":
        e.preventDefault();
        startShape(p);
        return;
      case "select":
      case "lasso": {
        e.preventDefault();
        const additive = e.shiftKey || e.metaKey || e.ctrlKey;
        if (el) {
          let ids = state.selection;
          if (additive) {
            if (ids.includes(el.id)) {
              ws.select(ids.filter((id) => id !== el.id));
              return;
            }
            ids = [...ids, el.id];
          } else if (!ids.includes(el.id)) {
            ids = [el.id];
          }
          ws.select(ids);
          startMove(p, ids);
          return;
        }
        const base = additive ? state.selection : [];
        ws.select(base);
        if (state.tool === "lasso") startLasso(p, base);
        else startMarquee(p, base);
        return;
      }
      default:
        return;
    }
  }

  function onDoubleClick(e: React.MouseEvent<HTMLDivElement>) {
    const state = ws.getState();
    if (state.tool !== "select" || state.panning) return;
    const target = e.target as HTMLElement;
    if (target.closest("[data-interactive]")) return;
    const elId = target.closest<HTMLElement>("[data-el]")?.dataset.el;
    const el = elId ? state.doc.elements.find((x) => x.id === elId) : undefined;
    if (el) {
      if (EDITABLE.has(el.type) && state.editingId !== el.id) ws.beginEdit(el.id);
      return;
    }
    // Double-click on empty paper starts a text box there.
    const p = toPage(e);
    ws.create(
      [makeElement("text", page.id, { x: Math.round(p.x - 4), y: Math.round(p.y - 14) }, { text: "", color: state.ink, size: state.textSize }, topZ(state.doc, page.id))],
      { edit: true },
    );
  }

  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

  return (
    <div
      ref={frameRef}
      data-page={page.id}
      onPointerDown={onPointerDown}
      onPointerMove={(e) => {
        // The eraser's outline follows the pointer as its cursor.
        if (tool !== "eraser" || e.buttons) return;
        setOverlay({ kind: "eraser", p: toPage(e), r: ws.getState().toolSettings.eraser.size / 2 });
      }}
      onPointerLeave={() => {
        if (overlay?.kind === "eraser") setOverlay(null);
      }}
      onClickCapture={(e) => {
        // Selecting a link or file with the AI cursor must not open or download it.
        if (tool !== "ai" || !(e.target as HTMLElement).closest("[data-el]")) return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onDoubleClick={onDoubleClick}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        if (!dropping) setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(false);
        const files = [...e.dataTransfer.files];
        if (files.length) ws.uploadFiles(files, { pageId: page.id, point: toPage(e) });
      }}
      className={cn(
        "relative touch-none overflow-hidden rounded-[3px] shadow-[0_1px_2px_rgb(0_0_0/0.04),0_12px_32px_-12px_rgb(0_0_0/0.18)] ring-1 transition-shadow duration-300 dark:shadow-black/50",
        active ? "ring-brand-accent/30" : "ring-black/[0.06] dark:ring-white/[0.06]",
        dropping && "ring-2 ring-brand-accent",
        tool === "text" && "cursor-text",
        tool === "sticky" && "cursor-copy",
        (tool === "shape" || tool === "lasso" || tool === "ai" || isInkTool(tool)) && "cursor-crosshair",
        tool === "ai" && "[&_[data-el],&_[data-el]_*]:cursor-crosshair!",
        tool === "eraser" && "cursor-none",
      )}
      style={{ width: PAGE_WIDTH * zoom, height: PAGE_HEIGHT * zoom }}
    >
      <PageSurface
        template={page.template}
        slots={page.slots}
        editor={slotEditor}
        className="origin-top-left rounded-[3px]"
        style={{ transform: `scale(${zoom})` }}
      >
        <NoteLinks elements={elements} />
        {sorted.map((el) => (
          <ElementView
            key={el.id}
            el={el}
            selected={selection.has(el.id)}
            editing={editingId === el.id}
            handles={single && tool !== "ai" && selection.has(el.id) && editingId !== el.id}
            zoom={zoom}
          />
        ))}
        {pending && pending.length > 0 && <PendingOutline elements={pending} zoom={zoom} />}
        {pendingNotes && <PendingNotes notes={pendingNotes} />}
        {overlay && (overlay.kind !== "eraser" || tool === "eraser") && <OverlayLayer overlay={overlay} zoom={zoom} />}
      </PageSurface>
    </div>
  );
});

function OverlayLayer({ overlay, zoom }: { overlay: Overlay; zoom: number }) {
  if (overlay.kind === "draft") {
    const b = bounds(overlay.el);
    return (
      <div className="pointer-events-none absolute opacity-80" style={{ left: b.x, top: b.y, width: b.w, height: b.h }}>
        <ShapeBody el={overlay.el} />
      </div>
    );
  }
  if (overlay.kind === "ink") {
    const el = overlay.el;
    return (
      <div className="pointer-events-none absolute" style={{ left: el.x, top: el.y, width: el.w, height: el.h }}>
        <InkBody el={el} />
      </div>
    );
  }
  const s = 1 / zoom;
  if (overlay.kind === "eraser") {
    const { p, r } = overlay;
    return (
      <div
        className="pointer-events-none absolute rounded-full border-zinc-500 bg-white/40 shadow-[0_0_0_1px_rgb(255_255_255/0.6)] dark:border-zinc-300 dark:bg-white/10 dark:shadow-[0_0_0_1px_rgb(0_0_0/0.5)]"
        style={{ left: p.x - r, top: p.y - r, width: r * 2, height: r * 2, borderWidth: 1.5 * s }}
      />
    );
  }
  if (overlay.kind === "marquee") {
    const { a, b } = overlay;
    return (
      <div
        className="pointer-events-none absolute rounded-[2px] border-brand-accent bg-brand-accent/[0.07]"
        style={{ left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y), borderWidth: s }}
      />
    );
  }
  return (
    <svg className="pointer-events-none absolute inset-0 size-full overflow-visible text-brand-accent" aria-hidden>
      <polygon
        points={overlay.points.map((p) => `${p.x},${p.y}`).join(" ")}
        fill="currentColor"
        fillOpacity={0.07}
        stroke="currentColor"
        strokeWidth={1.5 * s}
        strokeDasharray={`${5 * s} ${4 * s}`}
        strokeLinejoin="round"
      />
    </svg>
  );
}
