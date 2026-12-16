"use client";

/** What a person can do to the named parts of a template's paper (see `TemplateLayer.key`); the workspace sends each change to the backend. */
export type SlotEditor = {
  /** Show `label` in the part; null puts the template's own text back. */
  rename: (key: string, label: string | null) => void;
  remove: (key: string) => void;
  /** Put the part `x`/`y` page pixels away from where the template prints it. */
  move: (key: string, x: number, y: number) => void;
};

/** The largest move the backend accepts, in page pixels. */
const MAX_SLOT_OFFSET = 2000;
const DRAG_START_PX = 4;

export type SlotDrag = { key: string; x: number; y: number };

/**
 * Lets a named part be dragged. `live` reports where it is while the pointer is down (so lines attached to it can follow) and the editor saves
 * where it landed. A press that doesn't move does nothing, so a double-click still renames.
 */
export function dragProps(key: string, from: { x: number; y: number }, editor: SlotEditor | undefined, live: (drag: SlotDrag | null) => void) {
  if (!editor) return {};
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || !e.isPrimary || (e.target as HTMLElement).closest("input, button")) return;
      // The workspace scales the page with its zoom, so screen pixels are converted back to page pixels.
      const scale = e.currentTarget.getBoundingClientRect().width / e.currentTarget.offsetWidth || 1;
      const startX = e.clientX;
      const startY = e.clientY;
      const clamp = (n: number) => Math.max(-MAX_SLOT_OFFSET, Math.min(MAX_SLOT_OFFSET, Math.round(n)));
      let landed: { x: number; y: number } | null = null;

      const move = (ev: PointerEvent) => {
        const dx = (ev.clientX - startX) / scale;
        const dy = (ev.clientY - startY) / scale;
        if (!landed && Math.hypot(dx, dy) * scale < DRAG_START_PX) return;
        landed = { x: clamp(from.x + dx), y: clamp(from.y + dy) };
        live({ key, ...landed });
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        live(null);
        if (landed) editor.move(key, landed.x, landed.y);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    },
  };
}
