import type { PageElement } from "@/lib/notebooks/elements";

/**
 * Timing for content the agent adds while it streams: ink strokes draw in
 * along their path and other elements fade up, one after another, so the
 * page fills in like someone writing on it.
 *
 * Entries are read when an element mounts and expire on their own, so a
 * remount (or React's dev double-mount) never replays a finished animation.
 */

export type Reveal = { start: number; duration: number };

const reveals = new Map<string, Reveal>();
let cursor = 0;

function durationOf(el: PageElement) {
  if (el.type === "ink") {
    const n = el.data.points.length / 3;
    return Math.min(900, Math.max(160, n * 11));
  }
  return 260;
}

/** Queues elements to reveal in order, after anything already queued. */
export function queueReveal(els: PageElement[]) {
  const now = performance.now();
  for (const [id, r] of reveals) if (r.start + r.duration < now - 2000) reveals.delete(id);
  cursor = Math.max(cursor, now);
  for (const el of els) {
    if (reveals.has(el.id)) continue;
    const duration = durationOf(el);
    reveals.set(el.id, { start: cursor, duration });
    // Overlap a little so drawing feels continuous.
    cursor += el.type === "ink" ? duration * 0.75 : 110;
  }
}

/** The element's pending animation as a CSS delay and duration, or null when it has none or it already played. */
export function revealFor(id: string): { delay: number; duration: number } | null {
  const r = reveals.get(id);
  if (!r) return null;
  const now = performance.now();
  if (now > r.start + r.duration) return null;
  return { delay: Math.round(r.start - now), duration: r.duration };
}
