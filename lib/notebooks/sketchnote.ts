import { z } from "zod";

import {
  DIAGRAM_MAX_H,
  DIAGRAM_MAX_W,
  HAND_CHAR,
  HAND_LG,
  HAND_MD,
  HAND_SM,
  PEN,
  coerceDiagram,
  derivedId,
  diagramSchema,
  doodleParts,
  drawing,
  handHeight,
  handStroke,
  inkPart,
  jit,
  noteTextHeight,
  notePointsHeight,
  partKey,
  resample,
  scaleParts,
  shift,
  strList,
  textPart,
  wrapWords,
  type DiagramSpec,
  type P,
  type Rand,
} from "@/lib/notebooks/diagram";
import { DOODLES, DOODLE_NAMES, doodleName, type DoodleName } from "@/lib/notebooks/doodles";
import { FONT_META, INK_COLORS, STICKY_FONT_SIZE, type InkColor, type MarkColor, type PageElement, type StickyColor } from "@/lib/notebooks/elements";
import { HIGHLIGHT_COLORS } from "@/lib/notebooks/ink";

/**
 * Sketchnotes: a whole illustrated study page, like a hand-made poster of
 * notes. A highlighted title with doodles, then numbered colored panels in
 * two columns, each with its own mini drawing (mind map, boxes, cycle, flow,
 * icon cards), hand-drawn table, explanation, bullets, sticky callout and a
 * "best for…" caption, closed by a takeaway banner.
 *
 * The page is built as a series of blocks (header, each row of panels,
 * footer) so it flows onto new pages between rows and is never cut through
 * a panel. Deterministic for a seed, like diagrams, so it can grow live
 * while the agent writes it.
 */

/* --------------------------------- Spec ---------------------------------- */

const iconSchema = z.enum(DOODLE_NAMES as [string, ...string[]]);
const visualSchema = diagramSchema.pick({ layout: true, nodes: true, edges: true });

const sectionSchema = z.object({
  heading: z.string().min(1).max(60),
  icon: iconSchema.optional(),
  color: z.enum(INK_COLORS).optional(),
  /** Span both columns. Sections with wide drawings or tables widen on their own. */
  wide: z.boolean().optional(),
  visual: visualSchema.optional(),
  text: z.string().max(600).optional(),
  points: z.array(z.string().max(160)).max(6).optional(),
  table: z.array(z.array(z.string().max(60)).min(1).max(5)).min(1).max(7).optional(),
  callout: z.string().max(180).optional(),
  caption: z.string().max(120).optional(),
});

export const sketchnoteSchema = z.object({
  title: z.string().max(90).optional(),
  subtitle: z.string().max(120).optional(),
  icon: iconSchema.optional(),
  /** Number badges on the section headings (on by default). */
  numbered: z.boolean().default(true),
  sections: z.array(sectionSchema).max(8),
  takeaway: z.string().max(120).optional(),
});

export type SketchnoteSpec = z.output<typeof sketchnoteSchema>;
type Section = SketchnoteSpec["sections"][number];

/* ------------------------------ Lenient input ---------------------------- */

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : undefined) || undefined;

const COLOR_WORDS: Record<string, InkColor> = {
  purple: "violet", lavender: "violet", indigo: "violet", lilac: "violet",
  blue: "sky", cyan: "sky", navy: "sky", aqua: "sky", teal: "emerald",
  green: "emerald", mint: "emerald", lime: "emerald",
  red: "rose", pink: "rose", coral: "rose", peach: "rose", magenta: "rose",
  orange: "amber", yellow: "amber", gold: "amber", mustard: "amber",
  black: "ink", gray: "ink", grey: "ink",
};
function color(v: unknown): InkColor | undefined {
  if (typeof v !== "string") return undefined;
  const k = v.trim().toLowerCase();
  return (INK_COLORS as readonly string[]).includes(k) ? (k as InkColor) : COLOR_WORDS[k];
}

function table(v: unknown): string[][] | undefined {
  if (!Array.isArray(v)) return undefined;
  const rows = v
    .flatMap((row) => {
      const cells = Array.isArray(row) ? row : row && typeof row === "object" ? Object.values(row) : [];
      const out = cells.slice(0, 5).map((c) => str(c, 60) ?? "");
      return out.some(Boolean) ? [out] : [];
    })
    .slice(0, 7);
  if (!rows.length) return undefined;
  // Every row gets the header's column count.
  const cols = rows[0].length;
  return rows.map((r) => Array.from({ length: cols }, (_, i) => r[i] ?? ""));
}

/**
 * Turns whatever the model sent into a valid spec, keeping every section it
 * can read so far. Returns null when there is nothing to draw yet.
 */
export function coerceSketchnote(raw: unknown): SketchnoteSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const sections = (Array.isArray(o.sections) ? o.sections : [])
    .flatMap((s): Section[] => {
      if (!s || typeof s !== "object") return [];
      const x = s as Record<string, unknown>;
      const heading = str(x.heading ?? x.title ?? x.name, 60);
      if (!heading) return [];
      const v = x.visual ?? x.diagram;
      const visual = v && typeof v === "object" ? coerceDiagram(v) : null;
      return [
        {
          heading,
          icon: doodleName(x.icon),
          color: color(x.color),
          wide: x.wide === true || undefined,
          visual: visual ? { layout: visual.layout, nodes: visual.nodes, edges: visual.edges } : undefined,
          text: str(x.text ?? x.explanation, 600),
          points: strList(x.points ?? x.bullets, 160, 6),
          table: table(x.table),
          callout: str(x.callout ?? x.sticky ?? x.tip, 180),
          caption: str(x.caption ?? x.best_for, 120),
        },
      ];
    })
    .slice(0, 8);
  const title = str(o.title, 90);
  if (!title && !sections.length) return null;
  const parsed = sketchnoteSchema.safeParse({
    title,
    subtitle: str(o.subtitle ?? o.tagline, 120),
    icon: doodleName(o.icon),
    numbered: o.numbered !== false,
    sections,
    takeaway: str(o.takeaway ?? o.footer, 120),
  });
  return parsed.success ? parsed.data : null;
}

/* --------------------------------- Layout -------------------------------- */

const W = DIAGRAM_MAX_W;
const GAP = 20;
const HALF = (W - GAP) / 2;
const PAD = 16;
/** Section colors when the model leaves them out, like a set of pastel markers. */
const SECTION_COLORS: InkColor[] = ["violet", "rose", "emerald", "amber", "sky"];
const MARK_FOR: Record<InkColor, MarkColor> = { violet: "violet", sky: "blue", rose: "pink", amber: "yellow", emerald: "green", ink: "yellow" };
const STICKY_FOR: Record<InkColor, StickyColor> = { violet: "purple", sky: "blue", rose: "pink", amber: "yellow", emerald: "green", ink: "yellow" };
const DECOR: DoodleName[] = ["sparkle", "star", "heart", "leaf", "sparkle", "plant"];

const sectionColor = (s: Section, i: number): InkColor => s.color ?? SECTION_COLORS[i % SECTION_COLORS.length];
const charsFor = (w: number, fs: number) => Math.max(6, Math.floor(w / (fs * HAND_CHAR)));

/** An open or closed hand-drawn rounded rectangle path. */
function roundRect(r: Rand, x: number, y: number, w: number, h: number, radius: number): P[] {
  const c = [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ].map((p) => ({ x: p.x + jit(r, 1.5), y: p.y + jit(r, 1.5) }));
  const ring: P[] = [];
  for (let i = 0; i < 4; i++) {
    const prev = c[(i + 3) % 4];
    const cur = c[i];
    const next = c[(i + 1) % 4];
    const d1 = Math.hypot(cur.x - prev.x, cur.y - prev.y) || 1;
    const d2 = Math.hypot(next.x - cur.x, next.y - cur.y) || 1;
    const rr = Math.min(radius, d1 / 2, d2 / 2);
    const a = { x: cur.x + ((prev.x - cur.x) * rr) / d1, y: cur.y + ((prev.y - cur.y) * rr) / d1 };
    const b = { x: cur.x + ((next.x - cur.x) * rr) / d2, y: cur.y + ((next.y - cur.y) * rr) / d2 };
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      ring.push({ x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * cur.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * cur.y + t * t * b.y });
    }
  }
  // Close past the start, the way a pen overshoots.
  return resample([...ring, ring[0], { x: ring[1].x + 6, y: ring[1].y + jit(r, 1.5) }], 8);
}

const circle = (cx: number, cy: number, rad: number, r: Rand): P[] =>
  Array.from({ length: 26 }, (_, i) => {
    const a = -Math.PI * 0.7 + (i / 24) * Math.PI * 2.1;
    const k = 1 + jit(r, 0.03);
    return { x: cx + Math.cos(a) * rad * k, y: cy + Math.sin(a) * rad * k };
  });

/** A marker swipe along a line of text. */
function swipe(id: string, x: number, y: number, w: number, size: number, colorIndex: number, r: Rand) {
  const pts = resample([{ x, y }, { x: x + w, y: y + jit(r, 2) }], 8).flatMap((q) => [q.x, q.y, 0.5]);
  return inkPart(id, pts, { tool: "highlighter", color: HIGHLIGHT_COLORS[colorIndex % HIGHLIGHT_COLORS.length], size, opacity: 0.38 });
}

type Built = { parts: PageElement[]; h: number };

/* -------------------------------- Header --------------------------------- */

function header(spec: SketchnoteSpec, seed: string): Built {
  const key = partKey(seed);
  const r = key.rand("header");
  const parts: PageElement[] = [];
  let y = 0;
  if (spec.title) {
    const inner = W - 140;
    const lines = wrapWords(spec.title, charsFor(inner - 16, HAND_LG));
    const lineH = HAND_LG * 1.25;
    const h = handHeight(lines.length, HAND_LG);
    const hue = Math.floor(r() * 6);
    lines.forEach((line, i) => {
      const lw = Math.min(inner, line.length * HAND_LG * HAND_CHAR + 24);
      parts.push(swipe(key.id(`title:mark:${i}`), (W - lw) / 2, i * lineH + lineH * 0.62, lw, HAND_LG * 0.6, hue + 2, r));
    });
    parts.push(textPart(key.id("title"), 70, 0, inner, h, { text: lines.join("\n"), color: "ink", size: "lg", font: "hand", align: "center" }));
    // The title's picture on the left and a scatter of little marks on the right, like a decorated notebook header.
    const longest = Math.max(...lines.map((l) => l.length)) * HAND_LG * HAND_CHAR;
    const right = Math.min(W - 30, W / 2 + longest / 2 + 14);
    const left = Math.max(0, W / 2 - longest / 2 - 70);
    if (spec.icon) parts.push(...doodleParts(DOODLES[spec.icon as DoodleName], left, Math.max(0, (h - 54) / 2), 54, "violet", (p) => key.id(`title:icon:${p}`), r));
    else parts.push(...doodleParts(DOODLES.sparkle, left + 20, 2, 26, "amber", (p) => key.id(`title:spark:${p}`), r));
    parts.push(...doodleParts(DOODLES.star, right, -2, 22, "amber", (p) => key.id(`title:star:${p}`), r));
    parts.push(...doodleParts(DOODLES.sparkle, right + 12, h - 22, 16, "rose", (p) => key.id(`title:spark2:${p}`), r));
    y = h + 6;
  }
  if (spec.subtitle) {
    const lines = wrapWords(spec.subtitle, charsFor(W - 120, HAND_MD));
    const h = handHeight(lines.length, HAND_MD);
    parts.push(textPart(key.id("subtitle"), 60, y, W - 120, h, { text: lines.join("\n"), color: "violet", size: "md", font: "hand", align: "center" }));
    const lw = lines.at(-1)!.length * HAND_MD * HAND_CHAR;
    parts.push(...doodleParts(DOODLES.heart, Math.min(W - 24, W / 2 + lw / 2 + 8), y + h - HAND_MD - 2, 18, "rose", (p) => key.id(`subtitle:heart:${p}`), r));
    y += h + 4;
  }
  return { parts, h: y ? y + 14 : 0 };
}

/* -------------------------------- Sections ------------------------------- */

/** The section's drawing laid out for a panel `width` wide (null when it has none). */
function visualFor(s: Section, seed: string, width: number, partial: boolean) {
  if (!s.visual) return null;
  const spec: DiagramSpec = { ...s.visual, edges: s.visual.edges ?? [] };
  return drawing(spec, seed, { partial, maxW: width - PAD * 2, compact: true });
}

/** Whether a section needs the full page width to stay legible. */
function needsWide(s: Section, i: number, seed: string, partial: boolean) {
  if (s.wide) return true;
  if (s.table && s.table[0].length > 3) return true;
  const d = visualFor(s, `${seed}:s${i}:v`, HALF, partial);
  return !!d && d.w > (HALF - PAD * 2) * 1.12;
}

function hand(id: string, x: number, y: number, w: number, lines: string[], fs: number, size: "sm" | "md" | "lg", c: InkColor, align?: "center") {
  const h = handHeight(lines.length, fs);
  return { part: textPart(id, x, y, w, h, { text: lines.join("\n"), color: c, size, font: "hand", ...(align ? { align } : {}) }), h };
}

/** A hand-ruled table: tinted header row, then the rows, written small by hand. */
function tableParts(rows: string[][], x: number, y: number, w: number, c: InkColor, key: ReturnType<typeof partKey>, k: string): Built {
  const r = key.rand(k);
  const cols = rows[0].length;
  const colW = w / cols;
  const per = charsFor(colW - 12, HAND_SM);
  const cells = rows.map((row) => row.map((cell) => wrapWords(cell, per)));
  const heights = cells.map((row) => Math.max(...row.map((l) => l.length)) * HAND_SM * 1.25 + 14);
  const total = heights.reduce((s, h) => s + h, 0);
  const parts: PageElement[] = [];
  const style = { ...PEN, color: c, size: 1.7 };
  // Header tint, then the outer frame and the rules.
  parts.push(inkPart(key.id(`${k}:head`), handStroke(r, roundRect(r, x, y, w, heights[0], 6), 0.5), { ...style, size: 1.2 }, 0.22));
  parts.push(inkPart(key.id(`${k}:frame`), handStroke(r, roundRect(r, x, y, w, total, 6), 0.6), style));
  let at = y;
  heights.slice(0, -1).forEach((h, i) => {
    at += h;
    parts.push(inkPart(key.id(`${k}:row:${i}`), handStroke(r, resample([{ x: x + 2, y: at }, { x: x + w - 2, y: at + jit(r, 1.5) }], 8), 0.5), { ...style, size: 1.3 }));
  });
  for (let j = 1; j < cols; j++) {
    const cx = x + colW * j;
    parts.push(inkPart(key.id(`${k}:col:${j}`), handStroke(r, resample([{ x: cx, y: y + 2 }, { x: cx + jit(r, 1.5), y: y + total - 2 }], 8), 0.5), { ...style, size: 1.3 }));
  }
  at = y;
  cells.forEach((row, i) => {
    row.forEach((lines, j) => {
      if (!lines.join("").trim()) return;
      const { part } = hand(key.id(`${k}:c:${i}:${j}`), x + colW * j + 4, at + 6, colW - 8, lines, HAND_SM, "sm", i === 0 ? c : "ink", i === 0 ? "center" : undefined);
      parts.push(part);
    });
    at += heights[i];
  });
  return { parts, h: total };
}

/** One section's contents inside a panel `width` wide, from its top-left corner. */
function sectionParts(spec: SketchnoteSpec, s: Section, i: number, width: number, seed: string, partial: boolean): Built {
  const key = partKey(`${seed}:s${i}`);
  const k = (p: string) => key.id(p);
  const r = key.rand("section");
  const c = sectionColor(s, i);
  const inner = width - PAD * 2;
  const parts: PageElement[] = [];

  // Heading row: number badge, highlighted heading, the section's picture on the right.
  const BADGE = 34;
  const ICON = 42;
  let headX = PAD;
  if (spec.numbered) {
    parts.push(inkPart(k("badge"), handStroke(r, circle(PAD + BADGE / 2, PAD + BADGE / 2, BADGE / 2, r), 0.4), { ...PEN, color: c, size: 2 }, 0.28));
    parts.push(hand(k("badge:n"), PAD, PAD + 1, BADGE, [String(i + 1)], HAND_MD, "md", "ink", "center").part);
    headX += BADGE + 10;
  }
  const headW = width - headX - PAD - (s.icon ? ICON + 8 : 22);
  // Full-width panels letter their heading large; half panels a size down, so they stay compact.
  const big = width > HALF && s.heading.length * HAND_LG * HAND_CHAR <= headW;
  const fs = big ? HAND_LG : HAND_MD;
  const lines = wrapWords(s.heading, charsFor(headW, fs));
  const head = handHeight(lines.length, fs);
  const headY = PAD + Math.max(0, (BADGE - fs * 1.25) / 2);
  parts.push(textPart(k("heading"), headX, headY, headW, head, { text: lines.join("\n"), color: "ink", size: big ? "lg" : "md", font: "hand", mark: MARK_FOR[c] }));
  if (s.icon) parts.push(...doodleParts(DOODLES[s.icon as DoodleName], width - PAD - ICON, PAD - 4, ICON, c, (p) => k(`icon:${p}`), r));
  else parts.push(...doodleParts(DOODLES[DECOR[i % DECOR.length]], width - PAD - 16, PAD, 16, c, (p) => k(`decor:${p}`), r));
  let y = Math.max(headY + head, PAD + BADGE, s.icon ? PAD - 4 + ICON : 0) + 12;

  if (s.visual) {
    let d = visualFor(s, `${seed}:s${i}:v`, width, partial)!;
    if (d.w > inner) {
      const f = inner / d.w;
      d = { parts: scaleParts(d.parts, f), w: Math.ceil(d.w * f), h: Math.ceil(d.h * f) };
    }
    parts.push(...shift(d.parts, (width - d.w) / 2, y));
    y += d.h + 10;
  }
  if (s.table) {
    const t = tableParts(s.table, PAD, y, inner, c, key, "table");
    parts.push(...t.parts);
    y += t.h + 14;
  }
  if (s.text) {
    const h = noteTextHeight(s.text, inner);
    parts.push(textPart(k("text"), PAD, y, inner, h, { text: s.text, color: "ink", size: "md" }));
    y += h + 6;
  }
  if (s.points?.length) {
    const h = notePointsHeight(s.points, inner);
    parts.push({
      id: k("points"),
      pageId: "",
      type: "list",
      x: PAD,
      y,
      w: inner,
      h,
      z: 0,
      data: { style: "bullet", items: s.points.map((text, j) => ({ id: derivedId(`${seed}:s${i}`, `p${j}`), text })) },
    });
    y += h + 6;
  }
  if (s.callout) {
    const sw = Math.min(inner, 270);
    const sfs = STICKY_FONT_SIZE * FONT_META.hand.scale;
    const lines = wrapWords(s.callout, Math.max(8, Math.floor((sw - 32) / (sfs * HAND_CHAR))));
    const sh = Math.ceil(lines.length * sfs * 1.375 + 40);
    const sx = i % 2 ? PAD : width - PAD - sw;
    parts.push({ id: k("callout"), pageId: "", type: "sticky", x: sx, y: y + 4, w: sw, h: sh, z: 0, data: { text: s.callout, color: STICKY_FOR[c], font: "hand" } });
    y += sh + 14;
  }
  if (s.caption) {
    const lines = wrapWords(s.caption, charsFor(inner - 30, HAND_SM));
    const cap = hand(k("caption"), PAD, y, inner - 24, lines, HAND_SM, "sm", c);
    parts.push(cap.part);
    const lw = lines.at(-1)!.length * HAND_SM * HAND_CHAR;
    parts.push(...doodleParts(DOODLES.heart, Math.min(width - PAD - 16, PAD + lw + 10), y + cap.h - HAND_SM - 4, 15, "rose", (p) => k(`caption:heart:${p}`), r));
    y += cap.h + 4;
  }
  return { parts, h: y + PAD - 4 };
}

/** A row of one wide panel or two side by side, framed in each section's color. */
function row(spec: SketchnoteSpec, items: { s: Section; i: number }[], width: number, seed: string, partial: boolean): Built {
  const built = items.map(({ s, i }) => sectionParts(spec, s, i, width, seed, partial));
  const h = Math.max(...built.map((b) => b.h));
  const parts: PageElement[] = [];
  items.forEach(({ s, i }, j) => {
    const key = partKey(`${seed}:s${i}`);
    const r = key.rand("frame");
    const frame = inkPart(key.id("frame"), handStroke(r, roundRect(r, 2, 2, width - 4, h - 4, 18), 0.9), { ...PEN, color: sectionColor(s, i), size: 1.6 }, 0.05);
    parts.push(...shift([frame, ...built[j].parts], j * (width + GAP), 0));
  });
  // A panel taller than a page would be cut: shrink it to fit.
  if (h > DIAGRAM_MAX_H) return { parts: scaleParts(parts, DIAGRAM_MAX_H / h), h: DIAGRAM_MAX_H };
  return { parts, h };
}

function footer(text: string, seed: string): Built {
  const key = partKey(seed);
  const r = key.rand("footer");
  const lines = wrapWords(text, charsFor(W - 140, HAND_MD));
  const textW = Math.max(...lines.map((l) => l.length)) * HAND_MD * HAND_CHAR + 20;
  const w = Math.min(W, textW + 110);
  const th = handHeight(lines.length, HAND_MD);
  const h = th + 22;
  const x = (W - w) / 2;
  const parts: PageElement[] = [
    inkPart(key.id("footer:pill"), handStroke(r, roundRect(r, x, 0, w, h, h / 2), 0.8), { ...PEN, color: "rose", size: 1.8 }, 0.16),
    ...doodleParts(DOODLES.star, x + 18, h / 2 - 11, 22, "amber", (p) => key.id(`footer:star:${p}`), r),
    textPart(key.id("footer:text"), x + 48, 11, w - 96, th, { text: lines.join("\n"), color: "ink", size: "md", font: "hand", align: "center" }),
    ...doodleParts(DOODLES.heart, x + w - 40, h / 2 - 10, 20, "rose", (p) => key.id(`footer:heart:${p}`), r),
  ];
  return { parts, h: h + 4 };
}

/**
 * The sketchnote as blocks to place in order: the header, each row of
 * panels, and the takeaway. Every block starts at 0,0 and fits on one page.
 */
export function buildSketchnote(spec: SketchnoteSpec, seed: string, opts: { partial?: boolean } = {}): PageElement[][] {
  const partial = !!opts.partial;
  const blocks: PageElement[][] = [];
  const head = header(spec, seed);
  if (head.parts.length) blocks.push(head.parts);

  const wide = spec.sections.map((s, i) => needsWide(s, i, seed, partial));
  let pair: { s: Section; i: number }[] = [];
  const flush = (force: boolean) => {
    if (!pair.length) return;
    // A half panel left on its own takes the full width, unless its partner may still be streaming in.
    const lone = pair.length === 1 && (force || !partial);
    blocks.push(row(spec, pair, lone ? W : HALF, seed, partial).parts);
    pair = [];
  };
  spec.sections.forEach((s, i) => {
    if (wide[i]) {
      flush(true);
      blocks.push(row(spec, [{ s, i }], W, seed, partial).parts);
      return;
    }
    pair.push({ s, i });
    if (pair.length === 2) flush(false);
  });
  flush(false);

  if (spec.takeaway) blocks.push(footer(spec.takeaway, seed).parts);
  return blocks;
}
