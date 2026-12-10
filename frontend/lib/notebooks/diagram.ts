import { z } from "zod";

import { DOODLES, DOODLE_NAMES, doodleName, type Doodle } from "@/lib/notebooks/doodles";
import { DEFAULT_FONT, FONT_META, HAND_SCALE, INK_COLORS, LIST_FONT_SIZE, TEXT_SIZES, type ElementOf, type InkColor, type PageElement } from "@/lib/notebooks/elements";
import { HIGHLIGHT_COLORS, buildInk, type InkStyle } from "@/lib/notebooks/ink";

/**
 * Hand-drawn diagrams. The agent describes a diagram as nodes and edges with
 * a layout; this module lays it out and turns it into sketchy pen strokes
 * (ink elements) plus handwritten labels, title and explanation, as one block.
 *
 * Everything is deterministic for a given seed, so a diagram rebuilt while
 * the agent is still streaming keeps the same ids, shapes and wobble.
 */

/* --------------------------------- Spec ---------------------------------- */

export const DIAGRAM_LAYOUTS = ["flow-down", "flow-right", "mindmap", "cycle", "timeline", "grid"] as const;
/**
 * `none` draws no outline: just the icon and label, for sketchnote-style illustrations.
 * `cloud` is a bumpy thought cloud; `note` a taped sticky-paper card.
 */
export const NODE_SHAPES = ["box", "rounded", "ellipse", "circle", "diamond", "none", "cloud", "note"] as const;
export const EDGE_STYLES = ["arrow", "line", "both"] as const;

const iconSchema = z.enum(DOODLE_NAMES as [string, ...string[]]);

export const diagramSchema = z.object({
  title: z.string().max(120).optional(),
  /** A doodle drawn beside the title. */
  icon: iconSchema.optional(),
  layout: z.enum(DIAGRAM_LAYOUTS),
  nodes: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        label: z.string().min(1).max(90),
        shape: z.enum(NODE_SHAPES).optional(),
        color: z.enum(INK_COLORS).optional(),
        highlight: z.boolean().optional(),
        icon: iconSchema.optional(),
        /** Short bullet lines written inside the card under its label ("main topics"). */
        details: z.array(z.string().max(60)).max(4).optional(),
      }),
    )
    .min(1)
    .max(24),
  edges: z
    .array(
      z.object({
        from: z.string().max(40),
        to: z.string().max(40),
        label: z.string().max(40).optional(),
        style: z.enum(EDGE_STYLES).optional(),
      }),
    )
    .max(40)
    .default([]),
  explanation: z.string().max(1200).optional(),
  points: z.array(z.string().max(240)).max(8).optional(),
});

export type DiagramSpec = z.output<typeof diagramSchema>;
type SpecNode = DiagramSpec["nodes"][number];
type SpecEdge = DiagramSpec["edges"][number];

/** Drops duplicate nodes, edges to unknown nodes, self-loops and blank text. */
export function normalizeDiagram(spec: DiagramSpec): DiagramSpec {
  const seen = new Set<string>();
  const nodes = spec.nodes
    .map((n) => {
      const details = n.details?.map((d) => d.trim()).filter(Boolean);
      return {
        ...n,
        label: n.label.trim(),
        details: details?.length ? details : undefined,
      };
    })
    .filter((n) => n.label && !seen.has(n.id) && (seen.add(n.id), true));
  const edgeKeys = new Set<string>();
  const edges = spec.edges.filter((e) => {
    const key = `${e.from}->${e.to}`;
    if (e.from === e.to || !seen.has(e.from) || !seen.has(e.to) || edgeKeys.has(key)) return false;
    edgeKeys.add(key);
    return true;
  });
  return {
    ...spec,
    title: spec.title?.trim() || undefined,
    explanation: spec.explanation?.trim() || undefined,
    points: spec.points?.map((p) => p.trim()).filter(Boolean),
    nodes,
    edges,
  };
}

/* ------------------------------ Lenient input ---------------------------- */

const COLOR_ALIASES: Record<string, InkColor> = {
  black: "ink",
  gray: "ink",
  grey: "ink",
  dark: "ink",
  default: "ink",
  purple: "violet",
  indigo: "violet",
  lavender: "violet",
  blue: "sky",
  cyan: "sky",
  navy: "sky",
  aqua: "sky",
  green: "emerald",
  teal: "emerald",
  lime: "emerald",
  mint: "emerald",
  red: "rose",
  pink: "rose",
  magenta: "rose",
  crimson: "rose",
  orange: "amber",
  yellow: "amber",
  gold: "amber",
  brown: "amber",
};
const SHAPE_ALIASES: Record<string, (typeof NODE_SHAPES)[number]> = {
  rect: "box",
  rectangle: "box",
  square: "box",
  process: "rounded",
  round: "rounded",
  pill: "rounded",
  oval: "ellipse",
  terminal: "ellipse",
  start: "ellipse",
  end: "ellipse",
  decision: "diamond",
  rhombus: "diamond",
  plain: "none",
  text: "none",
  icon: "none",
  free: "none",
  borderless: "none",
  bubble: "cloud",
  thought: "cloud",
  "thought-bubble": "cloud",
  puff: "cloud",
  sticky: "note",
  "sticky-note": "note",
  postit: "note",
  "post-it": "note",
  paper: "note",
  card: "note",
};
const LAYOUT_ALIASES: Record<string, (typeof DIAGRAM_LAYOUTS)[number]> = {
  flowchart: "flow-down",
  flow: "flow-down",
  tree: "flow-down",
  hierarchy: "flow-down",
  vertical: "flow-down",
  "top-down": "flow-down",
  horizontal: "flow-right",
  pipeline: "flow-right",
  "left-right": "flow-right",
  roadmap: "flow-right",
  path: "flow-right",
  "learning-path": "flow-right",
  steps: "flow-right",
  "mind-map": "mindmap",
  mind_map: "mindmap",
  radial: "mindmap",
  "concept-map": "mindmap",
  loop: "cycle",
  circular: "cycle",
  circle: "cycle",
  sequence: "timeline",
  history: "timeline",
  sketchnote: "grid",
  illustration: "grid",
  icons: "grid",
  boxes: "grid",
  boxing: "grid",
  cards: "grid",
  columns: "grid",
  comparison: "grid",
  overview: "grid",
};

function oneOf<T extends string>(list: readonly T[], aliases: Record<string, T>, v: unknown): T | undefined {
  if (typeof v !== "string") return undefined;
  const k = v
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");
  if ((list as readonly string[]).includes(k)) return k as T;
  return aliases[k] ?? aliases[k.replace(/-/g, "_")] ?? aliases[k.replace(/-/g, "")];
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : undefined) || undefined;

/** A list of short strings from an array, or from one string split on new lines or "•". */
export function strList(v: unknown, max: number, count: number): string[] | undefined {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(/\n|•/) : [];
  const out = raw.flatMap((x) => str(typeof x === "string" ? x.replace(/^\s*[-*•]\s*/, "") : x, max) ?? []).slice(0, count);
  return out.length ? out : undefined;
}

/**
 * Turns whatever the model sent into a valid spec: unknown colors, shapes and
 * layouts map to the nearest supported one, over-long text and lists are
 * trimmed, and broken nodes or edges are dropped, so a small slip never
 * loses the whole drawing. Returns null when there is nothing to draw.
 */
export function coerceDiagram(raw: unknown): DiagramSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const nodes = (Array.isArray(o.nodes) ? o.nodes : [])
    .flatMap((n) => {
      if (!n || typeof n !== "object") return [];
      const x = n as Record<string, unknown>;
      const label = str(x.label ?? x.text ?? x.name, 90);
      const id = str(x.id, 40) ?? label?.slice(0, 40);
      if (!label || !id) return [];
      return [
        {
          id,
          label,
          shape: oneOf(NODE_SHAPES, SHAPE_ALIASES, x.shape),
          color: oneOf(INK_COLORS, COLOR_ALIASES, x.color),
          highlight: x.highlight === true || undefined,
          icon: doodleName(x.icon),
          details: strList(x.details ?? x.points ?? x.bullets, 60, 4),
        },
      ];
    })
    .slice(0, 24);
  if (!nodes.length) return null;
  const edges = (Array.isArray(o.edges) ? o.edges : [])
    .flatMap((e) => {
      if (!e || typeof e !== "object") return [];
      const x = e as Record<string, unknown>;
      const from = str(x.from ?? x.source, 40);
      const to = str(x.to ?? x.target, 40);
      if (!from || !to) return [];
      return [
        {
          from,
          to,
          label: str(x.label, 40),
          style: oneOf(EDGE_STYLES, {}, x.style),
        },
      ];
    })
    .slice(0, 40);
  const points = (Array.isArray(o.points) ? o.points : []).flatMap((p) => str(p, 240) ?? []).slice(0, 8);
  const parsed = diagramSchema.safeParse({
    title: str(o.title, 120),
    icon: doodleName(o.icon),
    layout: oneOf(DIAGRAM_LAYOUTS, LAYOUT_ALIASES, o.layout) ?? "flow-down",
    nodes,
    edges,
    explanation: str(o.explanation, 1200),
    points: points.length ? points : undefined,
  });
  return parsed.success ? normalizeDiagram(parsed.data) : null;
}

/**
 * Parses JSON that may be cut off mid-stream, keeping only what is final:
 * unfinished strings, numbers and array items are left out, while unfinished
 * objects and arrays keep what they hold so far. Returns undefined when the
 * text is not JSON at all.
 */
export function parsePartialJson(src: string): unknown {
  let i = 0;
  type R = { v: unknown; done: boolean };
  const isContainer = (v: unknown) => typeof v === "object" && v !== null;
  const ws = () => {
    while (i < src.length && /\s/.test(src[i])) i++;
  };
  const ESC: Record<string, string> = {
    n: "\n",
    t: "\t",
    r: "\r",
    b: "\b",
    f: "\f",
  };

  function string(): R {
    i++;
    let out = "";
    while (i < src.length) {
      const c = src[i];
      if (c === '"') {
        i++;
        return { v: out, done: true };
      }
      if (c === "\\") {
        if (i + 1 >= src.length) break;
        const n = src[i + 1];
        if (n === "u") {
          if (i + 6 > src.length) break;
          out += String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16));
          i += 6;
        } else {
          out += ESC[n] ?? n;
          i += 2;
        }
        continue;
      }
      out += c;
      i++;
    }
    i = src.length;
    return { v: out, done: false };
  }

  function literal(): R {
    const rest = src.slice(i);
    const m = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(rest);
    if (!m) {
      if (["true", "false", "null"].some((w) => w.startsWith(rest)) || /^-?[\d.eE+-]*$/.test(rest)) {
        i = src.length;
        return { v: undefined, done: false };
      }
      throw new Error("Not JSON");
    }
    i += m[0].length;
    const t = m[0];
    // A number running into the end of the text may still be growing.
    return {
      v: t === "true" ? true : t === "false" ? false : t === "null" ? null : Number(t),
      done: i < src.length,
    };
  }

  function value(): R | null {
    ws();
    if (i >= src.length) return null;
    const c = src[i];
    if (c === "{") return object();
    if (c === "[") return array();
    if (c === '"') return string();
    return literal();
  }

  function object(): R {
    i++;
    const out: Record<string, unknown> = {};
    for (;;) {
      ws();
      if (i >= src.length) return { v: out, done: false };
      if (src[i] === "}") {
        i++;
        return { v: out, done: true };
      }
      if (src[i] === ",") {
        i++;
        continue;
      }
      if (src[i] !== '"') throw new Error("Not JSON");
      const key = string();
      if (!key.done) return { v: out, done: false };
      ws();
      if (i >= src.length) return { v: out, done: false };
      if (src[i] !== ":") throw new Error("Not JSON");
      i++;
      const val = value();
      if (!val) return { v: out, done: false };
      if (val.done || isContainer(val.v)) out[key.v as string] = val.v;
      if (!val.done) return { v: out, done: false };
    }
  }

  function array(): R {
    i++;
    const out: unknown[] = [];
    for (;;) {
      ws();
      if (i >= src.length) return { v: out, done: false };
      if (src[i] === "]") {
        i++;
        return { v: out, done: true };
      }
      if (src[i] === ",") {
        i++;
        continue;
      }
      const val = value();
      if (!val || !val.done) return { v: out, done: false };
      out.push(val.v);
    }
  }

  try {
    return value()?.v;
  } catch {
    return undefined;
  }
}

/* ------------------------- Deterministic randomness ---------------------- */

function hash(s: string) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0) * 4096 + (h1 >>> 20);
}

function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable v4-shaped UUID derived from `base` and `salt`. */
export function derivedId(base: string, salt: string) {
  const r = rng(hash(`${base}:${salt}`));
  const hex = Array.from({ length: 32 }, () => Math.floor(r() * 16).toString(16));
  hex[12] = "4";
  hex[16] = "89ab"[Math.floor(r() * 4)];
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

export type Rand = () => number;
export const jit = (r: Rand, a: number) => (r() * 2 - 1) * a;

/* ------------------------------ Text metrics ----------------------------- */

/** Widest a diagram block may be: the page minus its margins. */
export const DIAGRAM_MAX_W = 736;

export const HAND_MD = TEXT_SIZES.md * HAND_SCALE;
export const HAND_SM = TEXT_SIZES.sm * HAND_SCALE;
export const HAND_LG = TEXT_SIZES.lg * HAND_SCALE;
/** Average glyph width of the handwriting face, as a share of its size. */
export const HAND_CHAR = 0.42;
const HAND_LEADING = 1.25;

export function wrapWords(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (!line) line = word;
      else if (line.length + 1 + word.length <= maxChars) line += ` ${word}`;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

export const handHeight = (lines: number, fs: number) => Math.ceil(lines * fs * HAND_LEADING + 6);

/* --------------------------------- Layout -------------------------------- */

type Shape = (typeof NODE_SHAPES)[number];
type LaidNode = SpecNode & {
  shape: Shape;
  color: InkColor;
  lines: string[];
  detailLines: string[];
  /** Label font size in px, and the doodle's size; smaller in compact drawings. */
  fs: number;
  iconSize: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  order: number;
};

/** Height of a node's detail bullets, written small under the label. */
const detailsHeight = (lines: string[]) => (lines.length ? handHeight(lines.length, HAND_SM) + 4 : 0);

function sizeNode(n: SpecNode, fallbackShape: Shape, compact = false): Pick<LaidNode, "shape" | "lines" | "detailLines" | "fs" | "iconSize" | "w" | "h"> {
  const fs = compact ? HAND_SM : HAND_MD;
  const iconSize = compact ? 32 : ICON_SIZE;
  let shape = n.shape ?? fallbackShape;
  // Bullets need room to sit in: circles and diamonds with details become cards.
  if (n.details?.length && (shape === "circle" || shape === "diamond")) shape = "rounded";
  const lines = wrapWords(n.label, shape === "circle" ? 12 : compact ? 16 : 17);
  const detailLines = (n.details ?? []).flatMap((d) => wrapWords(`• ${d}`, 24));
  const detailW = detailLines.length ? Math.max(...detailLines.map((l) => l.length)) * HAND_SM * HAND_CHAR : 0;
  const detailH = detailsHeight(detailLines);
  const textW = Math.max(...lines.map((l) => l.length)) * fs * HAND_CHAR;
  const textH = lines.length * fs * HAND_LEADING;
  // An icon sits above the label, inside the outline.
  const iconH = n.icon ? iconSize + 6 : 0;
  let w = compact ? Math.min(200, Math.max(92, textW + 32, detailW + 26)) : Math.min(240, Math.max(116, textW + 44, detailW + 36));
  let h = (compact ? Math.max(44, textH + 20) : Math.max(60, textH + 30)) + iconH + detailH;
  if (shape === "none") {
    w = Math.min(230, Math.max(textW + 16, iconSize + 24, detailW + 16));
    h = textH + 14 + iconH + detailH;
  } else if (shape === "note") {
    // Square-ish paper with room for the tape on top.
    w = Math.min(240, Math.max(w, 128));
    h = Math.max(h + 12, Math.min(w, compact ? 110 : 150));
  } else if (shape === "ellipse" || shape === "cloud") {
    w = Math.min(shape === "cloud" ? 280 : 260, w * (shape === "cloud" ? 1.3 : 1.22));
    h *= shape === "cloud" ? 1.42 : 1.3;
  } else if (shape === "circle") {
    w = h = Math.max(compact ? 76 : 96, Math.max(textW + 36, textH + 36) * 1.1);
  } else if (shape === "diamond") {
    w = Math.min(280, w * 1.45);
    h *= 1.7;
  }
  return {
    shape,
    lines,
    detailLines,
    fs,
    iconSize,
    w: Math.round(w),
    h: Math.round(h),
  };
}

/** Size icons are drawn at inside nodes. */
const ICON_SIZE = 46;

/** Rank of each node along the flow: longest path from a source, ignoring back edges. */
function ranks(nodes: SpecNode[], edges: SpecEdge[]) {
  const out = new Map<string, string[]>();
  for (const e of edges) out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
  const state = new Map<string, 1 | 2>();
  const dag: SpecEdge[] = [];
  const visit = (u: string) => {
    state.set(u, 1);
    for (const v of out.get(u) ?? []) {
      if (state.get(v) === 1) continue; // back edge: part of a loop
      dag.push({ from: u, to: v });
      if (!state.has(v)) visit(v);
    }
    state.set(u, 2);
  };
  for (const n of nodes) if (!state.has(n.id)) visit(n.id);
  const rank = new Map(nodes.map((n) => [n.id, 0]));
  for (let i = 0; i < nodes.length; i++) {
    let changed = false;
    for (const e of dag) {
      if (rank.get(e.to)! < rank.get(e.from)! + 1) {
        rank.set(e.to, rank.get(e.from)! + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return rank;
}

/** Nodes grouped by rank, ordered to reduce crossings. */
function layers(nodes: LaidNode[], edges: SpecEdge[]) {
  const rank = ranks(nodes, edges);
  const rows: LaidNode[][] = [];
  for (const n of nodes) (rows[rank.get(n.id)!] ??= []).push(n);
  const filled = rows.filter(Boolean);
  const parents = new Map<string, string[]>();
  for (const e of edges) parents.set(e.to, [...(parents.get(e.to) ?? []), e.from]);
  for (let sweep = 0; sweep < 2; sweep++) {
    for (let r = 1; r < filled.length; r++) {
      const pos = new Map(filled[r - 1].map((n, i) => [n.id, i]));
      const score = (n: LaidNode, i: number) => {
        const ps = (parents.get(n.id) ?? []).filter((p) => pos.has(p));
        return ps.length ? ps.reduce((s, p) => s + pos.get(p)!, 0) / ps.length : i;
      };
      filled[r] = filled[r]
        .map((n, i) => ({ n, s: score(n, i) }))
        .sort((a, b) => a.s - b.s)
        .map((x) => x.n);
    }
  }
  return filled;
}

function layoutFlowDown(nodes: LaidNode[], edges: SpecEdge[], maxW: number) {
  const rows: LaidNode[][] = [];
  // Rows wider than the page wrap onto extra lines.
  for (const row of layers(nodes, edges)) {
    let line: LaidNode[] = [];
    let width = 0;
    for (const n of row) {
      if (line.length && width + 40 + n.w > maxW) {
        rows.push(line);
        line = [];
        width = 0;
      }
      width += (line.length ? 40 : 0) + n.w;
      line.push(n);
    }
    if (line.length) rows.push(line);
  }
  let y = 0;
  let order = 0;
  for (const row of rows) {
    const gap = maxW < DIAGRAM_MAX_W ? 26 : 40;
    const rowW = row.reduce((s, n) => s + n.w, 0) + gap * (row.length - 1);
    const rowH = Math.max(...row.map((n) => n.h));
    let x = -rowW / 2;
    for (const n of row) {
      n.cx = x + n.w / 2;
      n.cy = y + rowH / 2;
      n.order = order++;
      x += n.w + gap;
    }
    y += rowH + (maxW < DIAGRAM_MAX_W ? 48 : 72);
  }
}

/** Left to right; returns false when it would not fit the page width. */
function layoutFlowRight(nodes: LaidNode[], edges: SpecEdge[], maxW: number) {
  const cols = layers(nodes, edges);
  const gap = maxW < DIAGRAM_MAX_W ? 56 : 84;
  const total = cols.reduce((s, c) => s + Math.max(...c.map((n) => n.w)), 0) + gap * (cols.length - 1);
  if (total > maxW) return false;
  let x = 0;
  let order = 0;
  for (const col of cols) {
    const colW = Math.max(...col.map((n) => n.w));
    const colH = col.reduce((s, n) => s + n.h, 0) + 36 * (col.length - 1);
    let y = -colH / 2;
    for (const n of col) {
      n.cx = x + colW / 2;
      n.cy = y + n.h / 2;
      n.order = order++;
      y += n.h + 36;
    }
    x += colW + gap;
  }
  return true;
}

/** Squeezes a radial layout into the page width, stretching it taller to compensate. */
function fitRadial(nodes: LaidNode[], maxW: number) {
  const left = Math.min(...nodes.map((n) => n.cx - n.w / 2));
  const right = Math.max(...nodes.map((n) => n.cx + n.w / 2));
  if (right - left <= maxW) return;
  const widest = Math.max(...nodes.map((n) => n.w));
  const f = Math.max(0.35, (maxW - widest) / (right - left - widest));
  const g = Math.min(1.6, 1 / f);
  for (const n of nodes) {
    n.cx *= f;
    n.cy *= g;
  }
}

/** A tree around the root; returns the tree edges used to connect it. */
function layoutMindmap(nodes: LaidNode[], edges: SpecEdge[], maxW: number): SpecEdge[] {
  const root = nodes.find((n) => n.highlight) ?? nodes[0];
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    adj.set(e.from, [...(adj.get(e.from) ?? []), e.to]);
    adj.set(e.to, [...(adj.get(e.to) ?? []), e.from]);
  }
  const parent = new Map<string, string | null>([[root.id, null]]);
  const queue = [root.id];
  while (queue.length) {
    const u = queue.shift()!;
    for (const v of adj.get(u) ?? []) {
      if (parent.has(v)) continue;
      parent.set(v, u);
      queue.push(v);
    }
  }
  for (const n of nodes) if (!parent.has(n.id)) parent.set(n.id, root.id);

  const children = new Map<string, LaidNode[]>();
  for (const n of nodes) {
    const p = parent.get(n.id);
    if (p) children.set(p, [...(children.get(p) ?? []), n]);
  }
  const leaves = (id: string): number => {
    const c = children.get(id) ?? [];
    return c.length ? c.reduce((s, n) => s + leaves(n.id), 0) : 1;
  };
  const first = children.get(root.id) ?? [];
  const r1 = Math.max(maxW < DIAGRAM_MAX_W ? 130 : 190, (first.reduce((s, n) => s + n.w, 0) + first.length * 30) / (2 * Math.PI));
  const palette: InkColor[] = ["violet", "sky", "emerald", "rose", "amber"];
  let order = 0;
  root.cx = 0;
  root.cy = 0;
  root.order = order++;

  const place = (id: string, from: number, to: number, depth: number, color: InkColor | null) => {
    const kids = children.get(id) ?? [];
    const total = kids.reduce((s, n) => s + leaves(n.id), 0);
    let a = from;
    kids.forEach((k, i) => {
      const span = ((to - from) * leaves(k.id)) / total;
      const angle = a + span / 2;
      const radius = r1 + (depth - 1) * (maxW < DIAGRAM_MAX_W ? 130 : 170);
      k.cx = Math.cos(angle) * radius;
      k.cy = Math.sin(angle) * radius;
      k.order = order++;
      const c = color ?? palette[i % palette.length];
      if (!k.color || k.color === "ink") k.color = c;
      place(k.id, a, a + span, depth + 1, c);
      a += span;
    });
  };
  place(root.id, -Math.PI / 2, Math.PI * 1.5, 1, null);
  fitRadial(nodes, maxW);
  separate(nodes, root);

  const tree: SpecEdge[] = [];
  for (const n of nodes) {
    const p = parent.get(n.id);
    if (!p) continue;
    const given = edges.find((e) => (e.from === p && e.to === n.id) || (e.to === p && e.from === n.id));
    tree.push({
      from: p,
      to: n.id,
      label: given?.label,
      style: given?.style ?? "line",
    });
  }
  return tree;
}

/**
 * Pushes overlapping nodes apart (radial layouts can crowd neighbours,
 * especially icon cards). `fixed` stays put. Small, deterministic relaxation.
 */
function separate(nodes: LaidNode[], fixed?: LaidNode, gap = 26) {
  for (let pass = 0; pass < 80; pass++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const ox = (a.w + b.w) / 2 + gap - Math.abs(a.cx - b.cx);
        const oy = (a.h + b.h) / 2 + gap - Math.abs(a.cy - b.cy);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        // Move along the axis that needs the smaller push, away from each other.
        const alongX = ox / (a.w + b.w) < oy / (a.h + b.h);
        const push = (alongX ? ox : oy) / 2 + 0.5;
        const sign = alongX ? Math.sign(b.cx - a.cx || i - j) : Math.sign(b.cy - a.cy || i - j);
        const share = a === fixed ? [0, 2] : b === fixed ? [2, 0] : [1, 1];
        if (alongX) {
          a.cx -= sign * push * share[0];
          b.cx += sign * push * share[1];
        } else {
          a.cy -= sign * push * share[0];
          b.cy += sign * push * share[1];
        }
      }
    }
    if (!moved) break;
  }
}

function layoutCycle(nodes: LaidNode[], maxW: number) {
  const n = nodes.length;
  const ring = nodes.reduce((s, x) => s + Math.max(x.w, x.h), 0) + n * 40;
  // Neighbours on the ring must clear each other's boxes, not just their widths.
  const chord = Math.max(...nodes.map((x) => Math.hypot(x.w, x.h))) * 0.8 + 30;
  const radius = Math.max(maxW < DIAGRAM_MAX_W ? 110 : 150, ring / (2 * Math.PI), n > 1 ? chord / (2 * Math.sin(Math.PI / n)) : 0);
  nodes.forEach((node, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    node.cx = Math.cos(a) * radius;
    node.cy = Math.sin(a) * radius;
    node.order = i;
  });
  fitRadial(nodes, maxW);
  separate(nodes);
}

/**
 * A long chain (a roadmap, many steps) as rows that zig-zag: left to right,
 * then right to left, so each arrow stays short and the drawing fills the
 * page's width instead of running down it in one thin column.
 */
function layoutSnake(nodes: LaidNode[], edges: SpecEdge[], maxW: number) {
  const ordered = layers(nodes, edges).flat();
  const gapX = 60;
  const gapY = 58;
  const cellW = Math.max(...ordered.map((n) => n.w));
  const fit = Math.max(1, Math.min(ordered.length, Math.floor((maxW + gapX) / (cellW + gapX))));
  const cols = Math.ceil(ordered.length / Math.ceil(ordered.length / fit));
  let y = 0;
  for (let start = 0, row = 0; start < ordered.length; start += cols, row++) {
    const line = ordered.slice(start, start + cols);
    const rowH = Math.max(...line.map((n) => n.h));
    line.forEach((n, i) => {
      const col = row % 2 ? cols - 1 - i : i;
      n.cx = -((cols - 1) * (cellW + gapX)) / 2 + col * (cellW + gapX);
      n.cy = y + rowH / 2;
      n.order = start + i;
    });
    y += rowH + gapY;
  }
}

/** Edges that shape a flow's layout; while streaming, nodes still missing their incoming edge hang off the node before them. */
function flowEdges(spec: DiagramSpec, partial?: boolean): SpecEdge[] {
  if (!partial || (spec.layout !== "flow-down" && spec.layout !== "flow-right")) return spec.edges;
  const targeted = new Set(spec.edges.map((e) => e.to));
  return [...spec.edges, ...spec.nodes.slice(1).flatMap((n, i) => (targeted.has(n.id) ? [] : [{ from: spec.nodes[i].id, to: n.id }]))];
}

/** A flow that is mostly one path (a roadmap, a list of steps) rather than a branching tree. */
function isChainLike(spec: DiagramSpec, partial?: boolean) {
  if ((spec.layout !== "flow-down" && spec.layout !== "flow-right") || spec.nodes.length < 4) return false;
  const rank = ranks(spec.nodes, flowEdges(spec, partial));
  const perRank = new Map<number, number>();
  for (const r of rank.values()) perRank.set(r, (perRank.get(r) ?? 0) + 1);
  return perRank.size > 1 && Math.max(...perRank.values()) <= 2;
}

/** Rows of cards, as many per row as fit the page: an illustrated overview, like a sketchnote. */
function layoutGrid(nodes: LaidNode[], maxW: number) {
  const gapX = maxW < DIAGRAM_MAX_W ? 22 : 36;
  const gapY = maxW < DIAGRAM_MAX_W ? 28 : 40;
  const cellW = Math.max(...nodes.map((n) => n.w));
  const fit = Math.max(1, Math.min(nodes.length, Math.floor((maxW + gapX) / (cellW + gapX)), nodes.length <= 4 ? 4 : Math.ceil(Math.sqrt(nodes.length * 1.6))));
  // Even rows (2×2 rather than 3 + 1), so no card is left alone on the last row.
  const cols = Math.ceil(nodes.length / Math.ceil(nodes.length / fit));
  let y = 0;
  for (let start = 0; start < nodes.length; start += cols) {
    const row = nodes.slice(start, start + cols);
    const rowH = Math.max(...row.map((n) => n.h));
    const rowW = row.length * cellW + (row.length - 1) * gapX;
    row.forEach((n, i) => {
      n.cx = -rowW / 2 + cellW / 2 + i * (cellW + gapX);
      n.cy = y + rowH / 2;
      n.order = start + i;
    });
    y += rowH + gapY;
  }
}

/** Events alternate either side of a vertical spine. */
function layoutTimeline(nodes: LaidNode[]) {
  let y = 0;
  nodes.forEach((n, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    n.cx = side * (n.w / 2 + 46);
    n.cy = y + n.h / 2;
    n.order = i;
    y += n.h * 0.62 + 26;
  });
}

/* --------------------------------- Strokes ------------------------------- */

export type P = { x: number; y: number };

/** Samples a polyline every `step` px. */
export function resample(pts: P[], step: number): P[] {
  const out: P[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = 1; k <= n; k++)
      out.push({
        x: a.x + ((b.x - a.x) * k) / n,
        y: a.y + ((b.y - a.y) * k) / n,
      });
  }
  return out;
}

/** Low-frequency wobble along the path's normal and a pressure curve that tapers at the ends. */
export function handStroke(r: Rand, path: P[], amp = 1.3): number[] {
  const n = path.length;
  const phase = [r() * 6.28, r() * 6.28];
  const freq = [0.9 + r() * 0.8, 2.3 + r() * 1.4];
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(n - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const t = n > 1 ? i / (n - 1) : 0;
    const off = amp * (Math.sin(t * Math.PI * 2 * freq[0] + phase[0]) * 0.7 + Math.sin(t * Math.PI * 2 * freq[1] + phase[1]) * 0.3) + jit(r, 0.25);
    const taper = Math.min(1, t / 0.12, (1 - t) / 0.12);
    const p = 0.28 + 0.3 * Math.max(0, taper) + 0.08 * Math.sin(t * 9 + phase[1]) + jit(r, 0.03);
    out.push(path[i].x + nx * off, path[i].y + ny * off, Math.min(1, Math.max(0.15, p)));
  }
  return out;
}

const rotate = (p: P, c: P, a: number): P => ({
  x: c.x + (p.x - c.x) * Math.cos(a) - (p.y - c.y) * Math.sin(a),
  y: c.y + (p.x - c.x) * Math.sin(a) + (p.y - c.y) * Math.cos(a),
});

/** The outline of a node as one continuous pen stroke that overshoots where it closes. */
function shapePath(r: Rand, node: LaidNode): P[] {
  const { cx, cy } = node;
  const hw = node.w / 2;
  const hh = node.h / 2;
  const c = { x: cx, y: cy };
  const tilt = jit(r, 0.012);

  if (node.shape === "cloud") {
    // Scalloped puffs around an ellipse, drawn in one loop.
    const bumps = Math.max(7, Math.round((hw + hh) / 26));
    const steps = bumps * 10;
    const phase = r() * 6.28;
    const pts: P[] = [];
    for (let i = 0; i <= steps + 4; i++) {
      const a = phase + (i / steps) * Math.PI * 2;
      const k = 0.86 + 0.14 * Math.abs(Math.sin((a - phase) * bumps * 0.5)) + jit(r, 0.008);
      pts.push(rotate({ x: cx + Math.cos(a) * hw * k, y: cy + Math.sin(a) * hh * k }, c, tilt));
    }
    return pts;
  }

  if (node.shape === "ellipse" || node.shape === "circle") {
    const start = -Math.PI * 0.75 + jit(r, 0.4);
    const sweep = Math.PI * 2 + 0.32 + r() * 0.2;
    const steps = Math.ceil(((hw + hh) * sweep) / 2 / 6);
    const wob = r() * 6.28;
    const pts: P[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = start + sweep * t;
      const k = 1 + 0.035 * Math.sin(a * 2 + wob) + t * 0.04;
      pts.push(rotate({ x: cx + Math.cos(a) * hw * k, y: cy + Math.sin(a) * hh * k }, c, tilt));
    }
    return pts;
  }

  let corners: P[];
  if (node.shape === "diamond") {
    corners = [
      { x: cx, y: cy - hh },
      { x: cx + hw, y: cy },
      { x: cx, y: cy + hh },
      { x: cx - hw, y: cy },
    ];
  } else {
    corners = [
      { x: cx - hw, y: cy - hh },
      { x: cx + hw, y: cy - hh },
      { x: cx + hw, y: cy + hh },
      { x: cx - hw, y: cy + hh },
    ];
  }
  corners = corners.map((p) => rotate({ x: p.x + jit(r, 2), y: p.y + jit(r, 2) }, c, tilt));

  const radius = node.shape === "rounded" ? Math.min(16, hh * 0.5) : node.shape === "box" ? 3 : 0;
  const ring: P[] = [];
  for (let i = 0; i < 4; i++) {
    const prev = corners[(i + 3) % 4];
    const cur = corners[i];
    const next = corners[(i + 1) % 4];
    if (!radius) {
      ring.push(cur);
      continue;
    }
    const d1 = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const d2 = Math.hypot(next.x - cur.x, next.y - cur.y);
    const a = {
      x: cur.x + ((prev.x - cur.x) * radius) / d1,
      y: cur.y + ((prev.y - cur.y) * radius) / d1,
    };
    const b = {
      x: cur.x + ((next.x - cur.x) * radius) / d2,
      y: cur.y + ((next.y - cur.y) * radius) / d2,
    };
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      ring.push({
        x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * cur.x + t * t * b.x,
        y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * cur.y + t * t * b.y,
      });
    }
  }
  // Start a little way along the first edge and run past the start to close it like a pen would.
  const startAt = 0.12 + r() * 0.2;
  const e0 = ring[0];
  const e1 = ring[1];
  const start = {
    x: e0.x + (e1.x - e0.x) * startAt,
    y: e0.y + (e1.y - e0.y) * startAt,
  };
  const overshoot = {
    x: e0.x + (e1.x - e0.x) * (startAt + 0.08 + r() * 0.08),
    y: e0.y + (e1.y - e0.y) * (startAt + 0.08 + r() * 0.08) + jit(r, 2.5),
  };
  return resample([start, ...ring.slice(1), ...ring.slice(0, 1), overshoot], 7);
}

/** Where a ray from the node's centre leaves its outline. */
function boundary(node: LaidNode, dx: number, dy: number, gap: number): P {
  const hw = node.w / 2;
  const hh = node.h / 2;
  const ax = Math.abs(dx) || 1e-6;
  const ay = Math.abs(dy) || 1e-6;
  let t: number;
  if (node.shape === "ellipse" || node.shape === "circle" || node.shape === "cloud") t = 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2);
  else if (node.shape === "diamond") t = 1 / (ax / hw + ay / hh);
  else t = Math.min(hw / ax, hh / ay);
  return { x: node.cx + dx * (t + gap), y: node.cy + dy * (t + gap) };
}

function bezier(a: P, c: P, b: P, t: number): P {
  return {
    x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x,
    y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y,
  };
}

/** A V-shaped arrowhead at `tip`, pointing away from `from`. */
function headPath(tip: P, from: P, size = 13): P[] {
  const a = Math.atan2(tip.y - from.y, tip.x - from.x);
  const wing = (s: number) => ({
    x: tip.x - Math.cos(a + s * 0.5) * size,
    y: tip.y - Math.sin(a + s * 0.5) * size,
  });
  return [...resample([wing(1), tip], 4), ...resample([tip, wing(-1)], 4).slice(1)];
}

/* --------------------------------- Build --------------------------------- */

export const PEN: InkStyle = {
  tool: "pen",
  color: "ink",
  size: 2.1,
  opacity: 1,
};

/** Colors given to nodes the model left uncolored, so every diagram reads in color. */
const NODE_PALETTE: InkColor[] = ["sky", "violet", "emerald", "amber", "rose"];
/** Opacity of the soft tint inside each node outline; sticky-paper notes are tinted deeper. */
const NODE_FILL = 0.13;
const NOTE_FILL = 0.3;

type Part = PageElement;

export function textPart(id: string, x: number, y: number, w: number, h: number, data: ElementOf<"text">["data"]): Part {
  return {
    id,
    pageId: "",
    type: "text",
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(w),
    h: Math.round(h),
    z: 0,
    data,
  };
}

export function inkPart(id: string, pts: number[], style: InkStyle, fill?: number): Part {
  const el = buildInk("", pts, style, 0, { id });
  return fill ? { ...el, data: { ...el.data, fill } } : el;
}

/**
 * Ids and wobble come from what each part shows (a node id, an edge's ends),
 * not from drawing order, so a diagram that grows while it streams keeps the
 * parts already on the page and only the new ones animate in.
 */
export const partKey = (seed: string) => ({
  id: (key: string) => derivedId(seed, key),
  rand: (key: string) => rng(hash(`${seed}|${key}`)),
});

/** A doodle as pen strokes in a `size` box at x,y, with soft tints inside its closed shapes. */
export function doodleParts(d: Doodle, x: number, y: number, size: number, fallback: InkColor, id: (part: string) => string, r: Rand): Part[] {
  const color = d.color && d.color !== "ink" ? d.color : fallback;
  const fills = new Set(d.fill ?? []);
  return d.strokes.map((stroke, i) => {
    const pts = resample(
      stroke.map((q) => ({
        x: x + (q.x / 100) * size,
        y: y + (q.y / 100) * size,
      })),
      3.5,
    );
    return inkPart(id(String(i)), handStroke(r, pts, 0.45), { ...PEN, color, size: 1.9 }, fills.has(i) ? 0.22 : undefined);
  });
}

export type DiagramBuildOptions = {
  /** The spec is still streaming: lay flows out as a chain until their edges arrive, so nodes don't pile into one row. */
  partial?: boolean;
  /** Widest the drawing should lay itself out (a panel inside a sketchnote is narrower than the page). */
  maxW?: number;
  /** Smaller labels, icons and cards, for a drawing inside a sketchnote panel or a drawing that would not fit a page. */
  compact?: boolean;
  /** Lay a chain-like flow out as zig-zag rows instead of one column. */
  snake?: boolean;
};

/** Strokes and labels for the drawing itself, in reading order, starting at 0,0. */
export function drawing(spec: DiagramSpec, seed: string, opts: DiagramBuildOptions) {
  const key = partKey(seed);
  const maxW = opts.maxW ?? DIAGRAM_MAX_W;
  const fallback: Shape = spec.layout === "mindmap" || spec.layout === "cycle" ? "ellipse" : "rounded";
  const nodes: LaidNode[] = spec.nodes.map((n, i) => {
    const size = sizeNode(n, spec.layout === "grid" ? (n.icon ? "none" : "rounded") : spec.layout === "mindmap" && i > 0 ? "rounded" : fallback, opts.compact);
    return { ...n, ...size, color: n.color ?? "ink", cx: 0, cy: 0, order: i };
  });
  if (spec.layout === "mindmap" && !nodes.some((n) => n.highlight)) nodes[0].highlight = true;

  let edges: SpecEdge[] = spec.edges;
  // While streaming, nodes whose incoming edges haven't arrived yet hang off the node before them.
  const layoutEdges = flowEdges(spec, opts.partial);
  let spine: P[] | null = null;
  switch (spec.layout) {
    case "flow-right":
      if (opts.snake) layoutSnake(nodes, layoutEdges, maxW);
      else if (!layoutFlowRight(nodes, layoutEdges, maxW)) layoutFlowDown(nodes, layoutEdges, maxW);
      break;
    case "mindmap":
      edges = layoutMindmap(nodes, edges, maxW);
      break;
    case "cycle":
      if (!edges.length)
        edges = nodes.map((n, i) => ({
          from: n.id,
          to: nodes[(i + 1) % nodes.length].id,
        }));
      layoutCycle(nodes, maxW);
      break;
    case "grid":
      layoutGrid(nodes, maxW);
      break;
    case "timeline": {
      layoutTimeline(nodes);
      const bottom = Math.max(...nodes.map((n) => n.cy)) + 24;
      spine = resample(
        [
          { x: 0, y: -18 },
          { x: 0, y: bottom },
        ],
        8,
      );
      break;
    }
    default:
      if (opts.snake) layoutSnake(nodes, layoutEdges, maxW);
      else layoutFlowDown(nodes, layoutEdges, maxW);
  }

  // Uncolored nodes get a color by position (mind maps already color by branch); decisions read as amber.
  nodes.forEach((n, i) => {
    if (n.color !== "ink") return;
    if (n.shape === "diamond") n.color = "amber";
    else if (spec.layout !== "mindmap") n.color = NODE_PALETTE[i % NODE_PALETTE.length];
  });

  // Move everything so the drawing starts at a small inset from 0,0.
  const pad = 10;
  const minX = Math.min(...nodes.map((n) => n.cx - n.w / 2), spine ? -20 : Infinity);
  const minY = Math.min(...nodes.map((n) => n.cy - n.h / 2), spine ? -18 : Infinity);
  for (const n of nodes) {
    n.cx += pad - minX;
    n.cy += pad - minY;
  }
  if (spine) spine = spine.map((p) => ({ x: p.x + pad - minX, y: p.y + pad - minY }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const centre = {
    x: nodes.reduce((s, n) => s + n.cx, 0) / nodes.length,
    y: nodes.reduce((s, n) => s + n.cy, 0) / nodes.length,
  };

  const parts: Part[] = [];

  if (spine)
    parts.push(
      inkPart(key.id("spine"), handStroke(key.rand("spine"), spine, 1.6), {
        ...PEN,
        size: 2.6,
      }),
    );

  const drawn = new Set<string>();
  const pendingEdges = [...edges];
  const sorted = [...nodes].sort((a, b) => a.order - b.order);

  const drawEdge = (e: SpecEdge) => {
    const ek = `e:${e.from}>${e.to}`;
    const id = (part: string) => key.id(`${ek}:${part}`);
    const r = key.rand(ek);
    const a = byId.get(e.from)!;
    const b = byId.get(e.to)!;
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const s = boundary(a, ux, uy, 9);
    const t = boundary(b, -ux, -uy, 9);
    const mid = { x: (s.x + t.x) / 2, y: (s.y + t.y) / 2 };
    const span = Math.hypot(t.x - s.x, t.y - s.y);
    if (span < 12) return;
    let bow = jit(r, Math.min(6, span * 0.05));
    if (spec.layout === "mindmap") bow = (r() > 0.5 ? 1 : -1) * span * 0.12;
    if (spec.layout === "cycle") {
      // Arc outward, away from the ring's centre.
      const nx = -(t.y - s.y) / span;
      const ny = (t.x - s.x) / span;
      const out = (mid.x - centre.x) * nx + (mid.y - centre.y) * ny;
      bow = (out >= 0 ? 1 : -1) * span * 0.18;
    }
    const ctrlFor = (b: number) => ({
      x: mid.x - ((t.y - s.y) / span) * b,
      y: mid.y + ((t.x - s.x) / span) * b,
    });
    // Edges that would cut through another node (skipping a row, looping back) swing around it instead.
    const others = nodes.filter((n) => n !== a && n !== b);
    const blocked = (b: number) => {
      const c = ctrlFor(b);
      for (let i = 1; i < 16; i++) {
        const p = bezier(s, c, t, i / 16);
        if (others.some((n) => Math.abs(p.x - n.cx) < n.w / 2 + 10 && Math.abs(p.y - n.cy) < n.h / 2 + 10)) return true;
      }
      return false;
    };
    if (blocked(bow)) {
      const prefer = bow >= 0 ? 1 : -1;
      for (const mag of [60, 100, 150, 210, 280, 360]) {
        const hit = [prefer * mag, -prefer * mag].find((b) => !blocked(b));
        if (hit !== undefined) {
          bow = hit;
          break;
        }
      }
    }
    const ctrl = ctrlFor(bow);
    const steps = Math.max(6, Math.ceil(span / 9));
    const curve = Array.from({ length: steps + 1 }, (_, i) => bezier(s, ctrl, t, i / steps));
    // Arrows take the color of the node they leave, so each step's links read with it.
    const color = a.color;
    const style = { ...PEN, color, size: 2.2 };
    parts.push(inkPart(id("line"), handStroke(r, curve, 0.9), style));
    const kind = e.style ?? "arrow";
    if (kind !== "line") parts.push(inkPart(id("head"), handStroke(r, headPath(t, curve[steps - 1]), 0.3), style));
    if (kind === "both") parts.push(inkPart(id("tail"), handStroke(r, headPath(s, curve[1]), 0.3), style));
    if (e.label) {
      const lines = wrapWords(e.label, 16);
      const w = Math.max(...lines.map((l) => l.length)) * HAND_SM * HAND_CHAR + 18;
      const h = handHeight(lines.length, HAND_SM);
      const m = bezier(s, ctrl, t, 0.5);
      const nx = -(t.y - s.y) / span;
      const ny = (t.x - s.x) / span;
      const side = bow >= 0 ? -1 : 1;
      const off = 6 + Math.abs(nx) * (w / 2) + Math.abs(ny) * (h / 2);
      parts.push(
        textPart(id("label"), m.x + nx * off * side - w / 2, m.y + ny * off * side - h / 2, w, h, {
          text: lines.join("\n"),
          color,
          size: "sm",
          font: "hand",
          align: "center",
        }),
      );
    }
  };

  for (const n of sorted) {
    const nk = `n:${n.id}`;
    const id = (part: string) => key.id(`${nk}:${part}`);
    const r = key.rand(nk);
    const hw = n.w / 2;
    const hh = n.h / 2;
    if (n.highlight) {
      // A loose highlighter scribble behind the node.
      const pts: P[] = [];
      const rows = Math.max(2, Math.round((n.h - 16) / 14));
      for (let i = 0; i <= rows; i++) {
        const y = n.cy - hh + 10 + ((n.h - 20) * i) / rows;
        const inset = n.shape === "ellipse" || n.shape === "circle" || n.shape === "cloud" ? hw * (1 - Math.sqrt(Math.max(0, 1 - ((y - n.cy) / hh) ** 2))) + 8 : 10;
        const left = { x: n.cx - hw + inset + jit(r, 3), y };
        const right = { x: n.cx + hw - inset + jit(r, 3), y: y + jit(r, 2) };
        pts.push(...(i % 2 ? [right, left] : [left, right]));
      }
      const flat = resample(pts, 10).flatMap((p) => [p.x, p.y, 0.5]);
      parts.push(
        inkPart(id("hl"), flat, {
          tool: "highlighter",
          color: HIGHLIGHT_COLORS[0],
          size: 16,
          opacity: 0.4,
        }),
      );
    }
    if (spine) {
      // A dot on the spine and a short tick to the event.
      const sx = spine[0].x;
      const dot: P[] = [];
      for (let i = 0; i <= 14; i++) {
        const a = (i / 14) * Math.PI * 2.2;
        dot.push({ x: sx + Math.cos(a) * 5, y: n.cy + Math.sin(a) * 5 });
      }
      parts.push(inkPart(id("dot"), handStroke(r, dot, 0.2), { ...PEN, color: n.color, size: 3 }, 0.5));
      const edgeX = n.cx < sx ? n.cx + hw + 6 : n.cx - hw - 6;
      parts.push(
        inkPart(
          id("tick"),
          handStroke(
            r,
            resample(
              [
                { x: sx + (n.cx < sx ? -8 : 8), y: n.cy },
                { x: edgeX, y: n.cy + jit(r, 2) },
              ],
              6,
            ),
            0.4,
          ),
          { ...PEN, color: n.color },
        ),
      );
    }
    if (n.shape !== "none") {
      const fill = n.shape === "note" ? NOTE_FILL : NODE_FILL;
      parts.push(
        inkPart(
          id("shape"),
          handStroke(r, shapePath(r, n), n.shape === "note" ? 0.7 : 1.3),
          {
            ...PEN,
            color: n.color,
            size: n.highlight ? 2.6 : n.shape === "note" ? 1.6 : 2.2,
          },
          fill,
        ),
      );
    }
    if (n.shape === "note") {
      // A strip of tape holding the paper to the page.
      const ty = n.cy - hh + 1;
      const tape = resample(
        [
          { x: n.cx - 22, y: ty + jit(r, 2) },
          { x: n.cx + 22, y: ty + jit(r, 2) },
        ],
        6,
      ).flatMap((q) => [q.x, q.y, 0.5]);
      parts.push(
        inkPart(id("tape"), tape, {
          tool: "highlighter",
          color: HIGHLIGHT_COLORS[(n.order + 2) % HIGHLIGHT_COLORS.length],
          size: 13,
          opacity: 0.55,
        }),
      );
    }
    const textH = handHeight(n.lines.length, n.fs);
    const textW = n.w - (n.shape === "diamond" ? n.w * 0.3 : n.shape === "cloud" || n.shape === "ellipse" ? n.w * 0.2 : 14);
    const iconH = n.icon ? n.iconSize + 6 : 0;
    const detailH = detailsHeight(n.detailLines);
    const top = n.cy - (textH + iconH + detailH) / 2 + (n.shape === "note" ? 4 : 0);
    if (n.icon) parts.push(...doodleParts(DOODLES[n.icon as keyof typeof DOODLES], n.cx - n.iconSize / 2, top, n.iconSize, n.color, (part) => id(`icon:${part}`), r));
    parts.push(
      textPart(id("label"), n.cx - textW / 2, top + iconH, textW, textH, {
        text: n.lines.join("\n"),
        color: n.color,
        size: n.fs === HAND_SM ? "sm" : "md",
        font: "hand",
        align: "center",
      }),
    );
    if (n.detailLines.length) {
      // Bullets written small under the label, like notes inside a box.
      const dw = Math.min(textW, Math.max(...n.detailLines.map((l) => l.length)) * HAND_SM * HAND_CHAR + 14);
      parts.push(
        textPart(id("details"), n.cx - dw / 2, top + iconH + textH + 2, dw, detailH - 4, {
          text: n.detailLines.join("\n"),
          color: "ink",
          size: "sm",
          font: "hand",
        }),
      );
    }
    drawn.add(n.id);
    // Connect each edge as soon as both its ends are on the page.
    for (let i = pendingEdges.length - 1; i >= 0; i--) {
      const e = pendingEdges[i];
      if (drawn.has(e.from) && drawn.has(e.to)) {
        pendingEdges.splice(i, 1);
        drawEdge(e);
      }
    }
  }

  let w = 0;
  let h = 0;
  for (const p of parts) {
    w = Math.max(w, p.x + p.w);
    h = Math.max(h, p.y + p.h);
  }
  return { parts, w: Math.ceil(w + pad), h: Math.ceil(h + pad) };
}

export const shift = (parts: Part[], dx: number, dy: number) => parts.map((p) => ({ ...p, x: Math.round(p.x + dx), y: Math.round(p.y + dy) }) as Part);

/** Tallest a diagram block may be, so it always fits on one page and is never cut. */
export const DIAGRAM_MAX_H = 940;

/** Shrinks a drawing that would not fit the page; labels drop a size so they stay inside their shapes. */
export function scaleParts(parts: Part[], f: number): Part[] {
  const px = {
    sm: TEXT_SIZES.sm,
    md: TEXT_SIZES.md,
    lg: TEXT_SIZES.lg,
  } as const;
  return parts.map((p) => {
    const q = {
      ...p,
      x: p.x * f,
      y: p.y * f,
      w: Math.round(p.w * f),
      h: Math.round(p.h * f),
    } as Part;
    if (q.type !== "text" && q.type !== "list" && q.type !== "sticky") return q;
    // Text can't shrink below the smallest size, so its box keeps the room the
    // (possibly smaller) font still needs, centred where the scaled box was:
    // otherwise labels re-wrap into narrow boxes and spill over their shapes.
    let ratio = 1;
    if (q.type === "text") {
      const from = q.data.size;
      const to = f < 0.85 ? (from === "lg" ? "md" : "sm") : from;
      ratio = px[to] / px[from];
      q.data = { ...q.data, size: to };
    }
    const w = Math.max(q.w, Math.round(p.w * ratio));
    const h = Math.max(q.h, Math.round(p.h * ratio));
    return {
      ...q,
      x: p.x * f + (p.w * f - w) / 2,
      y: p.y * f + (p.h * f - h) / 2,
      w,
      h,
    } as Part;
  });
}

/* Height estimates for the notes under a diagram, written in the default face; they match `estimateHeight`. */
const NOTE = FONT_META[DEFAULT_FONT];
const NOTE_MD = TEXT_SIZES.md * NOTE.scale;
const NOTE_LIST = LIST_FONT_SIZE * NOTE.scale;
const noteLines = (text: string, w: number, fs: number) => {
  const perLine = Math.max(8, Math.floor((w - 12) / (fs * NOTE.char)));
  return text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
};
export const noteTextHeight = (text: string, w: number) => Math.ceil(noteLines(text, w, NOTE_MD) * NOTE_MD * NOTE.leading + 8);
const LIST_LINE = Math.round(Math.max(24, NOTE_LIST * NOTE.leading));
export const notePointsHeight = (points: string[], w: number) => points.reduce((h, t) => h + noteLines(t, w - 36, NOTE_LIST) * LIST_LINE, 0) + (points.length - 1) * 6 + 8;

export type BuiltDiagram = {
  /** Arrangements of the block, most compact first; the first that fits is placed. */
  variants: PageElement[][];
  /** Notes too long to share a page with the drawing: they flow after it like ordinary text, onto the next page if needed. */
  trailing: PageElement[];
};

/** What frames a drawing: its title (with doodle), explanation and key points. */
export type DrawingMeta = {
  title?: string;
  icon?: string;
  explanation?: string;
  points?: string[];
};
export type Drawn = { parts: PageElement[]; w: number; h: number };

/**
 * Lays a title, explanation and points around a finished drawing (`frame`),
 * and measures how much a drawing would need to shrink to fit a page with
 * them (`fitOf`). Shared by diagrams and illustrations.
 */
export function framer(spec: DrawingMeta, seed: string) {
  const key = partKey(seed);
  const points = spec.points?.filter(Boolean) ?? [];
  const notes = Boolean(spec.explanation?.trim()) || points.length > 0;

  const stackedW = (dw: number) => Math.min(DIAGRAM_MAX_W, Math.max(dw, 560));
  const ICON_T = 40;

  /** Title with a marker swipe behind it (and its doodle, if any) at the top of a `width` column. */
  const titleParts = (width: number): { parts: PageElement[]; h: number } => {
    if (!spec.title) return { parts: [], h: 0 };
    const r = key.rand("title");
    const indent = spec.icon ? ICON_T + 12 : 0;
    const lines = wrapWords(spec.title, Math.floor((width - indent - 16) / (HAND_LG * HAND_CHAR)));
    const h = handHeight(lines.length, HAND_LG);
    const parts: PageElement[] = [];
    if (spec.icon)
      parts.push(...doodleParts(DOODLES[spec.icon as keyof typeof DOODLES], 0, Math.max(0, (h - ICON_T) / 2), ICON_T, "violet", (part) => key.id(`title:icon:${part}`), r));
    const lineW = Math.min(width - indent - 8, Math.max(...lines.map((l) => l.length)) * HAND_LG * HAND_CHAR + 16);
    // A highlighter swiped along the lower half of the last line, like a marked-up heading.
    const markY = h - HAND_LG * 0.45;
    const mark = resample(
      [
        { x: indent - 4, y: markY },
        { x: indent + lineW, y: markY + jit(r, 2) },
      ],
      8,
    )
      .map((q) => [q.x, q.y, 0.5])
      .flat();
    parts.push(
      inkPart(key.id("title:mark"), mark, {
        tool: "highlighter",
        color: HIGHLIGHT_COLORS[Math.floor(r() * 6) % HIGHLIGHT_COLORS.length],
        size: HAND_LG * 0.62,
        opacity: 0.38,
      }),
    );
    parts.push(
      textPart(key.id("title"), indent, 0, width - indent, h, {
        text: spec.title,
        color: "ink",
        size: "lg",
        font: "hand",
      }),
    );
    return { parts, h: h + 22 };
  };

  const fitOf = (dr: { w: number; h: number }) => Math.min(1, (DIAGRAM_MAX_H - titleParts(stackedW(dr.w)).h) / Math.max(1, dr.h), DIAGRAM_MAX_W / Math.max(1, dr.w));

  const frame = (drawn: Drawn): BuiltDiagram => {
    let d = drawn;
    const f = fitOf(d);
    if (f < 1)
      d = {
        parts: scaleParts(d.parts, f),
        w: Math.ceil(d.w * f),
        h: Math.ceil(d.h * f),
      };

    /** Explanation and key points, top-left at x,y in a `w` column. */
    const noteParts = (x: number, y: number, w: number): { parts: PageElement[]; h: number } => {
      const parts: PageElement[] = [];
      let at = y;
      if (spec.explanation) {
        const h = noteTextHeight(spec.explanation, w);
        parts.push(
          textPart(key.id("explanation"), x, at, w, h, {
            text: spec.explanation,
            color: "ink",
            size: "md",
          }),
        );
        at += h + 14;
      }
      if (points.length) {
        const h = notePointsHeight(points, w);
        parts.push({
          id: key.id("points"),
          pageId: "",
          type: "list",
          x,
          y: at,
          w,
          h,
          z: 0,
          data: {
            style: "bullet",
            items: points.map((text, i) => ({
              id: derivedId(seed, `p${i}`),
              text,
            })),
          },
        });
        at += h;
      }
      return { parts, h: at - y };
    };

    // Only one variant is ever placed, so they share ids: switching between them keeps the same elements.
    const stacked = (): BuiltDiagram => {
      const width = stackedW(d.w);
      const title = titleParts(width);
      const out = [...title.parts, ...shift(d.parts, Math.max(0, (width - d.w) / 2), title.h)];
      const below = title.h + d.h + 20;
      const n = noteParts(0, below, width);
      if (!notes || below + n.h <= DIAGRAM_MAX_H) return { variants: [[...out, ...n.parts]], trailing: [] };
      return { variants: [out], trailing: noteParts(0, 0, width).parts };
    };

    const side = (): PageElement[] | null => {
      if (!notes || d.w > 420) return null;
      const colX = d.w + 32;
      const colW = Math.min(DIAGRAM_MAX_W - colX, 360);
      if (colW < 240) return null;
      const title = titleParts(colX + colW);
      const n = noteParts(colX, title.h + 8, colW);
      if (title.h + Math.max(d.h, n.h + 8) > DIAGRAM_MAX_H) return null;
      return [...title.parts, ...shift(d.parts, 0, title.h), ...n.parts];
    };

    const base = stacked();
    // The compact arrangement carries its notes, so it is only offered when nothing trails.
    const compact = base.trailing.length ? null : side();
    return compact ? { variants: [compact, ...base.variants], trailing: [] } : base;
  };

  return { fitOf, frame };
}

/** A finished drawing with its title and notes, as a placeable block. */
export const frameDrawing = (spec: DrawingMeta, d: Drawn, seed: string) => framer(spec, seed).frame(d);

/**
 * The diagram as a ready-to-place block, in one or two arrangements: the
 * drawing with its explanation beside it (compact, for gaps on a busy page)
 * and stacked (title, drawing, explanation). Each variant starts at 0,0 and
 * fits within one page.
 */
export function buildDiagram(spec: DiagramSpec, seed: string, opts: DiagramBuildOptions = {}): BuiltDiagram {
  const clean = normalizeDiagram(spec);
  const { fitOf, frame } = framer(spec, seed);
  // Try arrangements until one fits the page as drawn: as given, then (for a
  // long chain) zig-zag rows, then smaller cards. Shrinking is the last resort,
  // since scaled-down labels get hard to read.
  const chain = isChainLike(clean, opts.partial);
  const tries: DiagramBuildOptions[] = chain
    ? [opts, { ...opts, snake: true }, { ...opts, snake: true, compact: true }, { ...opts, compact: true }]
    : [opts, { ...opts, compact: true }];
  let d = drawing(clean, seed, tries[0]);
  let f = fitOf(d);
  // A chain drawn as one column taller than ~2/3 of a page reads better across the page.
  const good = (dr: typeof d, i: number) => fitOf(dr) >= 1 && !(chain && i === 0 && dr.h > DIAGRAM_MAX_H * 0.66);
  if (!good(d, 0)) {
    for (let i = 1; i < tries.length; i++) {
      const next = drawing(clean, seed, tries[i]);
      const nf = fitOf(next);
      if (good(next, i)) {
        d = next;
        f = nf;
        break;
      }
      if (nf > f + 0.02) {
        d = next;
        f = nf;
      }
    }
  }

  return frame(d);
}
