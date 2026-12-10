import {
  INK_CLASS,
  INK_COLORS,
  INK_TOOLS,
  type ElementOf,
  type InkColor,
  type InkTool,
  type NotebookDoc,
  type PageElement,
} from "@/lib/notebooks/elements";

/**
 * Freehand ink: tool settings, stroke geometry, and erasing. Pure functions,
 * shared by the canvas (drawing, erasing, lasso) and the renderers.
 *
 * Points are flat [x, y, pressure, …] triples. Stored strokes keep them
 * relative to the element box (see `ElementData["ink"]`); while drawing and
 * erasing they are in page pixels.
 */

type Point = { x: number; y: number };

/* -------------------------------- Settings ------------------------------- */

export const PEN_SIZES = [1.5, 2.5, 4, 6, 9, 14, 20] as const;
export const PENCIL_SIZES = [1.5, 2.5, 4, 6, 9, 14] as const;
export const CHALK_SIZES = [3, 5, 8, 12, 18, 26] as const;
export const HIGHLIGHTER_SIZES = [12, 18, 26, 36, 48, 64] as const;
/** Eraser diameters in page pixels. */
export const ERASER_SIZES = [10, 20, 34, 52, 80, 120] as const;

/** Presets shown as thickness buttons; the slider covers everything in `SIZE_RANGE`. */
export const INK_SIZES: Record<InkTool, readonly number[]> = {
  pen: PEN_SIZES,
  pencil: PENCIL_SIZES,
  chalk: CHALK_SIZES,
  highlighter: HIGHLIGHTER_SIZES,
};
export const SIZE_RANGE: Record<InkTool | "eraser", { min: number; max: number; step: number }> = {
  pen: { min: 1, max: 30, step: 0.5 },
  pencil: { min: 1, max: 24, step: 0.5 },
  chalk: { min: 2, max: 40, step: 1 },
  highlighter: { min: 8, max: 80, step: 1 },
  eraser: { min: 6, max: 160, step: 2 },
};

/** Highlighter inks are always custom colours: they read the same on light and dark paper. */
export const HIGHLIGHT_COLORS = ["#facc15", "#a3e635", "#f472b6", "#38bdf8", "#fb923c", "#a78bfa", "#f87171", "#2dd4bf"] as const;

/** Extra fixed inks beyond the theme-aware palette, for pens, pencils and chalk. */
export const EXTRA_INK_COLORS = ["#0d9488", "#ea580c", "#db2777", "#2563eb", "#78350f", "#64748b", "#ffffff"] as const;

/** Every swatch offered to a tool, in display order. */
export function paletteFor(tool: InkTool): readonly string[] {
  return tool === "highlighter" ? HIGHLIGHT_COLORS : [...INK_COLORS, ...EXTRA_INK_COLORS];
}

/** Mid-tone hex for each palette ink, used to tint the tray illustrations and previews. */
export const INK_HEX: Record<InkColor, string> = {
  ink: "#27272a",
  violet: "#7c3aed",
  sky: "#0284c7",
  rose: "#e11d48",
  amber: "#f59e0b",
  emerald: "#059669",
};

export type InkSettings = { color: string; size: number };
export type EraserMode = "stroke" | "pixel";
export type ToolSettings = {
  pen: InkSettings;
  pencil: InkSettings;
  chalk: InkSettings;
  highlighter: InkSettings & { opacity: number };
  eraser: { mode: EraserMode; size: number };
};

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  pen: { color: "ink", size: 2.5 },
  pencil: { color: "ink", size: 2.5 },
  chalk: { color: "sky", size: 8 },
  highlighter: { color: HIGHLIGHT_COLORS[0], size: 18, opacity: 0.4 },
  eraser: { mode: "stroke", size: 20 },
};

export const isHex = (c: unknown): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
const isInkColor = (c: unknown): c is InkColor => (INK_COLORS as readonly unknown[]).includes(c);
export const isStrokeColor = (c: unknown): c is string => isHex(c) || isInkColor(c);

/** Reads saved settings, keeping defaults for anything missing or malformed. */
export function parseToolSettings(raw: unknown): ToolSettings {
  const d = DEFAULT_TOOL_SETTINGS;
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, Record<string, unknown> | undefined>;
  const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === "number" && v >= min && v <= max ? v : fallback);
  const ink = (key: InkTool): InkSettings => ({
    color: isStrokeColor(r[key]?.color) ? (r[key]!.color as string) : d[key].color,
    size: num(r[key]?.size, SIZE_RANGE[key].min, SIZE_RANGE[key].max, d[key].size),
  });
  return {
    pen: ink("pen"),
    pencil: ink("pencil"),
    chalk: ink("chalk"),
    highlighter: { ...ink("highlighter"), opacity: num(r.highlighter?.opacity, 0.1, 0.9, d.highlighter.opacity) },
    eraser: {
      mode: r.eraser?.mode === "pixel" ? "pixel" : "stroke",
      size: num(r.eraser?.size, SIZE_RANGE.eraser.min, SIZE_RANGE.eraser.max, d.eraser.size),
    },
  };
}

/** How to paint a stroke colour: palette inks use theme-aware classes, custom inks a fixed colour. */
export function inkPaint(color: string): { className?: string; color?: string } {
  if (isInkColor(color)) return { className: INK_CLASS[color] };
  return { color: isHex(color) ? color : INK_HEX.ink };
}

/** A concrete colour for illustrations. */
export const inkHex = (color: string) => (isInkColor(color) ? INK_HEX[color] : isHex(color) ? color : INK_HEX.ink);

/** Hue 0–360, saturation and value 0–1, for the colour picker. */
export function hexToHsv(hex: string) {
  const n = parseInt(inkHex(hex).slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}

export function hsvToHex(h: number, s: number, v: number) {
  const c = (k: number) => {
    const x = (k + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(x, 4 - x, 1))) * 255);
  };
  return `#${[c(5), c(3), c(1)].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

export const isInkTool = (t: string): t is InkTool => (INK_TOOLS as readonly string[]).includes(t);

/* -------------------------------- Geometry ------------------------------- */

/** Stroke width at a given pressure (0–1). Pens respond strongly, pencils and chalk a little, highlighters not at all. */
export function widthAt(tool: InkTool, size: number, p: number) {
  if (tool === "pen") return size * (0.35 + 1.3 * p);
  if (tool === "pencil") return size * (0.7 + 0.6 * p);
  if (tool === "chalk") return size * (0.85 + 0.3 * p);
  return size;
}

const maxWidth = (tool: InkTool, size: number) => widthAt(tool, size, 1);

const f = (n: number) => (Math.round(n * 100) / 100).toString();

/** Light 1-2-1 smoothing that removes hand jitter without moving the ends. */
function smooth(pts: number[]): number[] {
  const n = pts.length / 3;
  if (n < 3) return pts;
  const out = pts.slice();
  for (let i = 1; i < n - 1; i++) {
    for (let k = 0; k < 2; k++) out[i * 3 + k] = (pts[(i - 1) * 3 + k] + 2 * pts[i * 3 + k] + pts[(i + 1) * 3 + k]) / 4;
  }
  return out;
}

/** Quadratic curves through the midpoints of a polyline, starting with a lineTo/moveTo of the first point. */
function curveThrough(xy: number[], start: "M" | "L") {
  const n = xy.length / 2;
  let d = `${start}${f(xy[0])} ${f(xy[1])}`;
  if (n === 1) return d;
  for (let i = 1; i < n - 1; i++) {
    const mx = (xy[i * 2] + xy[i * 2 + 2]) / 2;
    const my = (xy[i * 2 + 1] + xy[i * 2 + 3]) / 2;
    d += `Q${f(xy[i * 2])} ${f(xy[i * 2 + 1])} ${f(mx)} ${f(my)}`;
  }
  return d + `L${f(xy[(n - 1) * 2])} ${f(xy[(n - 1) * 2 + 1])}`;
}

/** The centre line of a stroke, for highlighters and hit areas. */
export function centerline(points: number[]) {
  const pts = smooth(points);
  const xy: number[] = [];
  for (let i = 0; i < pts.length; i += 3) xy.push(pts[i], pts[i + 1]);
  if (xy.length === 2) return `M${f(xy[0])} ${f(xy[1])}l0.01 0`;
  return curveThrough(xy, "M");
}

/** A filled outline whose width follows pressure, with round caps. */
export function outline(points: number[], tool: InkTool, size: number) {
  const pts = smooth(points);
  const n = pts.length / 3;
  if (!n) return "";
  const w0 = widthAt(tool, size, pts[2]) / 2;
  let length = 0;
  for (let i = 1; i < n; i++) length += Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 1] - pts[i * 3 - 2]);
  if (n === 1 || length < 0.5) {
    const [x, y] = pts;
    return `M${f(x - w0)} ${f(y)}a${f(w0)} ${f(w0)} 0 1 0 ${f(w0 * 2)} 0a${f(w0)} ${f(w0)} 0 1 0 ${f(-w0 * 2)} 0Z`;
  }

  const left: number[] = [];
  const right: number[] = [];
  let nx = 0;
  let ny = 1;
  let wEnd = w0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    const tx = pts[b * 3] - pts[a * 3];
    const ty = pts[b * 3 + 1] - pts[a * 3 + 1];
    const len = Math.hypot(tx, ty);
    if (len > 1e-6) {
      nx = -ty / len;
      ny = tx / len;
    }
    const hw = widthAt(tool, size, pts[i * 3 + 2]) / 2;
    if (i === n - 1) wEnd = hw;
    const x = pts[i * 3];
    const y = pts[i * 3 + 1];
    left.push(x + nx * hw, y + ny * hw);
    right.push(x - nx * hw, y - ny * hw);
  }
  const rightRev: number[] = [];
  for (let i = n - 1; i >= 0; i--) rightRev.push(right[i * 2], right[i * 2 + 1]);

  return (
    curveThrough(left, "M") +
    `A${f(wEnd)} ${f(wEnd)} 0 0 0 ${f(rightRev[0])} ${f(rightRev[1])}` +
    curveThrough(rightRev, "L").replace(/^L[^QL]*/, "") +
    `A${f(w0)} ${f(w0)} 0 0 0 ${f(left[0])} ${f(left[1])}Z`
  );
}

/** Ramer–Douglas–Peucker on x/y, keeping each kept point's pressure. */
function simplify(pts: number[], epsilon: number) {
  const n = pts.length / 3;
  if (n < 3) return pts;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let best = -1;
    let bestD = epsilon;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i * 3], pts[i * 3 + 1], pts[a * 3], pts[a * 3 + 1], pts[b * 3], pts[b * 3 + 1]);
      // Keep points where pressure changes noticeably, so width variation survives.
      const dp = Math.abs(pts[i * 3 + 2] - (pts[a * 3 + 2] + pts[b * 3 + 2]) / 2) * 6;
      if (Math.max(d, dp) > bestD) {
        bestD = Math.max(d, dp);
        best = i;
      }
    }
    if (best !== -1) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
  return out;
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export type InkStyle = { tool: InkTool; color: string; size: number; opacity: number };

/** Builds a stroke element from points in page pixels. */
export function buildInk(
  pageId: string,
  pagePoints: number[],
  style: InkStyle,
  z: number,
  opts: { id?: string; simplify?: boolean } = {},
): ElementOf<"ink"> {
  const pts = opts.simplify ? simplify(pagePoints, 0.4) : pagePoints;
  const pad = maxWidth(style.tool, style.size) / 2 + 1;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    minX = Math.min(minX, pts[i]);
    minY = Math.min(minY, pts[i + 1]);
    maxX = Math.max(maxX, pts[i]);
    maxY = Math.max(maxY, pts[i + 1]);
  }
  const x = Math.floor(minX - pad);
  const y = Math.floor(minY - pad);
  const w = Math.ceil(maxX + pad) - x;
  const h = Math.ceil(maxY + pad) - y;
  const rel: number[] = [];
  for (let i = 0; i < pts.length; i += 3) {
    rel.push(Math.round((pts[i] - x) * 10) / 10, Math.round((pts[i + 1] - y) * 10) / 10, Math.round(pts[i + 2] * 100) / 100);
  }
  return {
    id: opts.id ?? crypto.randomUUID(),
    pageId,
    type: "ink",
    x,
    y,
    w,
    h,
    z,
    data: { tool: style.tool, color: style.color, size: Math.round(style.size * 100) / 100, opacity: style.opacity, points: rel, vw: w, vh: h },
  };
}

/** How much the element box is stretched relative to its points. */
function scaleOf(el: ElementOf<"ink">) {
  const sx = el.w / (el.data.vw || el.w || 1);
  const sy = el.h / (el.data.vh || el.h || 1);
  return { sx, sy, s: (Math.abs(sx) + Math.abs(sy)) / 2 };
}

/** The stroke's points in page pixels, with its size at the current scale. */
export function inkPagePoints(el: ElementOf<"ink">) {
  const { sx, sy, s } = scaleOf(el);
  const p = el.data.points;
  const out = new Array<number>(p.length);
  for (let i = 0; i < p.length; i += 3) {
    out[i] = el.x + p[i] * sx;
    out[i + 1] = el.y + p[i + 1] * sy;
    out[i + 2] = p[i + 2];
  }
  return { points: out, size: el.data.size * s };
}

/* -------------------------------- Erasing -------------------------------- */

const nearBox = (el: PageElement, q: Point, r: number) => q.x >= el.x - r && q.x <= el.x + el.w + r && q.y >= el.y - r && q.y <= el.y + el.h + r;

/** Whether an eraser circle at `q` touches the stroke. */
export function inkHit(el: ElementOf<"ink">, q: Point, r: number) {
  if (!nearBox(el, q, r)) return false;
  const { points, size } = inkPagePoints(el);
  const reach = r + maxWidth(el.data.tool, size) * 0.4;
  if (points.length === 3) return Math.hypot(points[0] - q.x, points[1] - q.y) <= reach;
  for (let i = 3; i < points.length; i += 3) {
    if (segDist(q.x, q.y, points[i - 3], points[i - 2], points[i], points[i + 1]) <= reach) return true;
  }
  return false;
}

/** Inserts points so none are further apart than `step`. */
function densify(pts: number[], step: number) {
  const out = [pts[0], pts[1], pts[2]];
  for (let i = 3; i < pts.length; i += 3) {
    const [ax, ay, ap] = [pts[i - 3], pts[i - 2], pts[i - 1]];
    const [bx, by, bp] = [pts[i], pts[i + 1], pts[i + 2]];
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / step);
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      out.push(ax + (bx - ax) * t, ay + (by - ay) * t, ap + (bp - ap) * t);
    }
  }
  return out;
}

/**
 * Cuts the part of a stroke under the eraser. Returns the surviving pieces
 * (the first keeps the stroke's id), or null when the eraser missed.
 */
export function inkCut(el: ElementOf<"ink">, q: Point, r: number): ElementOf<"ink">[] | null {
  if (!inkHit(el, q, r)) return null;
  const { points, size } = inkPagePoints(el);
  const pts = points.length > 3 ? densify(points, Math.max(0.75, r / 4)) : points;
  const pieces: number[][] = [];
  let run: number[] = [];
  for (let i = 0; i < pts.length; i += 3) {
    const reach = r + (widthAt(el.data.tool, size, pts[i + 2]) / 2) * 0.6;
    if (Math.hypot(pts[i] - q.x, pts[i + 1] - q.y) > reach) {
      run.push(pts[i], pts[i + 1], pts[i + 2]);
    } else {
      if (run.length >= 6) pieces.push(run);
      run = [];
    }
  }
  if (run.length >= 6) pieces.push(run);
  if (pieces.length === 1 && pieces[0].length === pts.length) return null;
  const style = { tool: el.data.tool, color: el.data.color, size, opacity: el.data.opacity };
  return pieces.map((p, i) => buildInk(el.pageId, p, style, el.z, { id: i === 0 ? el.id : undefined, simplify: true }));
}

/** Applies one eraser dab to a page. Returns the same doc when nothing was touched. */
export function eraseAt(doc: NotebookDoc, pageId: string, q: Point, r: number, mode: EraserMode): NotebookDoc {
  let changed = false;
  const out: PageElement[] = [];
  for (const el of doc.elements) {
    if (el.type !== "ink" || el.pageId !== pageId) {
      out.push(el);
      continue;
    }
    if (mode === "stroke") {
      if (inkHit(el, q, r)) changed = true;
      else out.push(el);
      continue;
    }
    const pieces = inkCut(el, q, r);
    if (!pieces) {
      out.push(el);
      continue;
    }
    changed = true;
    out.push(...pieces);
  }
  return changed ? { ...doc, elements: out } : doc;
}

/** Share of a stroke's points inside a lasso, for lasso selection. */
export function inkShareInside(el: ElementOf<"ink">, inside: (p: Point) => boolean) {
  const { points } = inkPagePoints(el);
  const n = points.length / 3;
  const step = Math.max(1, Math.floor(n / 40));
  let hit = 0;
  let total = 0;
  for (let i = 0; i < n; i += step) {
    total++;
    if (inside({ x: points[i * 3], y: points[i * 3 + 1] })) hit++;
  }
  return total ? hit / total : 0;
}

/** A gentle wave used to preview a tool's stroke at each size. */
export function previewPoints(width: number, height: number, pressure = true) {
  const pts: number[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = pressure ? 0.3 + 0.5 * Math.sin(Math.PI * t) : 0.5;
    pts.push(4 + t * (width - 8), height / 2 + Math.sin(t * Math.PI * 2) * (height / 2 - 6) * 0.6, p);
  }
  return pts;
}
