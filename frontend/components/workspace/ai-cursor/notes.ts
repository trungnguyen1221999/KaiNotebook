import { PAGE_HEIGHT, PAGE_WIDTH } from "@/components/workspace/page-surface";
import { clamp, estimateHeight, type Rect } from "@/components/workspace/element-factory";
import { type ElementData, type NotebookDoc } from "@/lib/notebooks/elements";

/** Quick notes: small AI explanations attached to elements on the page. */

export const NOTE_WIDTH = 230;
const NOTE_GAP = 18;
const EDGE = 12;

/** A note still being written, shown as a placeholder. */
export type PendingNote = { id: string; pageId: string; rect: Rect };

export const noteData = (text: string, ids: string[]): ElementData["sticky"] => ({ text, color: "purple", note: { for: ids } });

export const noteHeight = (data: ElementData["sticky"]) => estimateHeight({ type: "sticky", data }, NOTE_WIDTH);

export function unionRect(rects: Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
}

/** Distance between two boxes along one axis; 0 when they overlap on it. */
const gap = (a: number, aw: number, b: number, bw: number) => Math.max(0, b - (a + aw), a - (b + bw));

const overlapArea = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * Where a note goes: as close to its anchor as possible without covering
 * anything. On a crowded page it stays close and covers as little as it can,
 * rather than landing far away.
 */
export function placeNote(anchors: Rect[], taken: Rect[], size: { w: number; h: number }): Rect {
  const anchor = unionRect(anchors);
  const maxX = PAGE_WIDTH - EDGE - size.w;
  const maxY = Math.max(EDGE, PAGE_HEIGHT - EDGE - size.h);
  const xs = new Set<number>();
  const ys = new Set<number>();
  for (let x = EDGE; x <= maxX; x += 12) xs.add(x);
  for (let y = EDGE; y <= maxY; y += 12) ys.add(y);
  // Exact fits beside and lined up with the anchor.
  for (const x of [anchor.x + anchor.w + NOTE_GAP, anchor.x - NOTE_GAP - size.w, anchor.x]) xs.add(Math.round(clamp(x, EDGE, maxX)));
  for (const y of [anchor.y, anchor.y + anchor.h + NOTE_GAP, anchor.y - NOTE_GAP - size.h]) ys.add(Math.round(clamp(y, EDGE, maxY)));

  let best: Rect = { x: EDGE, y: EDGE, ...size };
  let bestCost = Infinity;
  for (const x of xs) {
    for (const y of ys) {
      const rect = { x, y, ...size };
      const dx = gap(anchor.x, anchor.w, x, size.w);
      const dy = gap(anchor.y, anchor.h, y, size.h);
      // Hugging the anchor is as bad as being far from it; level with its top looks tidiest.
      let cost = Math.abs(Math.max(dx, dy) - NOTE_GAP) + Math.min(dx, dy) + Math.abs(y - anchor.y) * 0.05 + (x < anchor.x ? 6 : 0);
      if (cost >= bestCost) continue;
      // Never hide what is being explained, unless it fills the page.
      for (const r of anchors) {
        const covered = overlapArea(rect, r);
        if (covered) cost += 600 + covered / 20;
      }
      for (const r of taken) {
        if (cost >= bestCost) break;
        const covered = overlapArea(rect, r);
        if (covered) cost += 120 + covered / 60;
      }
      if (cost < bestCost) {
        best = rect;
        bestCost = cost;
      }
    }
  }
  return best;
}

/** The ids plus quick notes attached only to them, which move along. */
export function withAttachedNotes(doc: NotebookDoc, ids: string[]): string[] {
  const moving = new Set(ids);
  const existing = new Set(doc.elements.map((el) => el.id));
  const out = [...ids];
  for (const el of doc.elements) {
    if (el.type !== "sticky" || !el.data.note || moving.has(el.id)) continue;
    const anchors = el.data.note.for.filter((id) => existing.has(id));
    if (anchors.length && anchors.every((id) => moving.has(id))) out.push(el.id);
  }
  return out;
}

/** The shortest straight line between two boxes; null when they touch. */
export function linkBetween(a: Rect, b: Rect) {
  const axis = (p: number, pw: number, q: number, qw: number): [number, number] => {
    if (p + pw < q) return [p + pw, q];
    if (q + qw < p) return [p, q + qw];
    const mid = (Math.max(p, q) + Math.min(p + pw, q + qw)) / 2;
    return [mid, mid];
  };
  const [x1, x2] = axis(a.x, a.w, b.x, b.w);
  const [y1, y2] = axis(a.y, a.h, b.y, b.h);
  return x1 === x2 && y1 === y2 ? null : { x1, y1, x2, y2 };
}

