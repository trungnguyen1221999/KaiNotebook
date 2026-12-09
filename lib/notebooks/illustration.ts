import { z } from "zod";

import {
  HAND_CHAR,
  HAND_MD,
  HAND_SM,
  PEN,
  framer,
  handHeight,
  handStroke,
  inkPart,
  jit,
  partKey,
  resample,
  strList,
  textPart,
  wrapWords,
  type BuiltDiagram,
  type P,
} from "@/lib/notebooks/diagram";
import { DOODLE_NAMES, doodleName } from "@/lib/notebooks/doodles";
import { INK_COLORS, type InkColor, type PageElement } from "@/lib/notebooks/elements";

/**
 * Labeled illustrations: a picture of the thing itself (a heart, a cell, a
 * flower, a volcano, a laptop) sketched from simple vector paths the agent
 * writes in a 400×400 box, with handwritten labels around it and leader
 * lines to the parts, like a textbook figure drawn in a notebook.
 */

/** The agent draws in this square; the notebook scales it to the page. */
export const ILLUSTRATION_BOX = 400;

export const STROKE_WIDTHS = ["thin", "normal", "bold"] as const;
const WIDTH_PX: Record<(typeof STROKE_WIDTHS)[number], number> = { thin: 1.4, normal: 2.2, bold: 3.3 };

export const illustrationSchema = z.object({
  title: z.string().max(120).optional(),
  icon: z.enum(DOODLE_NAMES as [string, ...string[]]).optional(),
  strokes: z
    .array(
      z.object({
        d: z.string().min(2).max(6000),
        color: z.enum(INK_COLORS).optional(),
        /** Tint inside the shape, 0–1. */
        fill: z.number().min(0).max(1).optional(),
        width: z.enum(STROKE_WIDTHS).optional(),
      }),
    )
    .min(1)
    .max(90),
  labels: z
    .array(
      z.object({
        text: z.string().min(1).max(60),
        x: z.number(),
        y: z.number(),
        color: z.enum(INK_COLORS).optional(),
        details: z.array(z.string().max(60)).max(3).optional(),
        side: z.enum(["left", "right"]).optional(),
      }),
    )
    .max(16)
    .default([]),
  explanation: z.string().max(1200).optional(),
  points: z.array(z.string().max(240)).max(8).optional(),
});

export type IllustrationSpec = z.output<typeof illustrationSchema>;

/* ------------------------------ Lenient input ---------------------------- */

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : undefined) || undefined;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);

const COLOR_WORDS: Record<string, InkColor> = {
  black: "ink", gray: "ink", grey: "ink", dark: "ink",
  purple: "violet", lavender: "violet", indigo: "violet",
  blue: "sky", cyan: "sky", navy: "sky",
  green: "emerald", teal: "emerald", sage: "emerald", lime: "emerald",
  red: "rose", pink: "rose", coral: "rose", crimson: "rose", maroon: "rose",
  orange: "amber", yellow: "amber", gold: "amber", brown: "amber", peach: "amber",
};
function color(v: unknown): InkColor | undefined {
  if (typeof v !== "string") return undefined;
  const k = v.trim().toLowerCase();
  return (INK_COLORS as readonly string[]).includes(k) ? (k as InkColor) : COLOR_WORDS[k];
}

function fillOf(v: unknown): number | undefined {
  if (v === true) return 0.25;
  const n = num(v);
  if (n === undefined || n <= 0) return undefined;
  return Math.min(0.7, n > 1 ? n / 100 : n);
}

/** Primitive shapes the model may send instead of path data, as path data. */
function primitiveToPath(x: Record<string, unknown>): string | undefined {
  const c = (k: string) => num(x[k]);
  if (x.circle || (c("cx") !== undefined && c("r") !== undefined)) {
    const [cx, cy, r] = Array.isArray(x.circle) ? (x.circle as unknown[]).map(num) : [c("cx"), c("cy"), c("r")];
    if (cx === undefined || cy === undefined || !r) return undefined;
    return `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
  }
  if (x.ellipse || (c("cx") !== undefined && c("rx") !== undefined)) {
    const [cx, cy, rx, ry] = Array.isArray(x.ellipse) ? (x.ellipse as unknown[]).map(num) : [c("cx"), c("cy"), c("rx"), c("ry")];
    if (cx === undefined || cy === undefined || !rx || !ry) return undefined;
    return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
  }
  const pts = x.points ?? x.polyline ?? x.polygon;
  if (Array.isArray(pts)) {
    const flat = pts.flatMap((p) => (Array.isArray(p) ? p : typeof p === "object" && p ? [(p as P).x, (p as P).y] : [p])).map(num);
    if (flat.length < 4 || flat.some((n) => n === undefined)) return undefined;
    const pairs = Array.from({ length: Math.floor(flat.length / 2) }, (_, i) => `${flat[i * 2]} ${flat[i * 2 + 1]}`);
    return `M ${pairs.join(" L ")}${x.polygon ? " Z" : ""}`;
  }
  return undefined;
}

/** Turns whatever the model sent into a valid spec; null when there is nothing to draw yet. */
export function coerceIllustration(raw: unknown): IllustrationSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const strokes = (Array.isArray(o.strokes) ? o.strokes : Array.isArray(o.paths) ? o.paths : [])
    .flatMap((s) => {
      if (typeof s === "string") return s.trim().length > 1 ? [{ d: s.slice(0, 6000) }] : [];
      if (!s || typeof s !== "object") return [];
      const x = s as Record<string, unknown>;
      const d = str(x.d ?? x.path, 6000) ?? primitiveToPath(x);
      if (!d) return [];
      const width = typeof x.width === "string" && (STROKE_WIDTHS as readonly string[]).includes(x.width) ? (x.width as (typeof STROKE_WIDTHS)[number]) : undefined;
      return [{ d, color: color(x.color ?? x.stroke), fill: fillOf(x.fill), width }];
    })
    .slice(0, 90);
  if (!strokes.length) return null;
  const labels = (Array.isArray(o.labels) ? o.labels : [])
    .flatMap((l) => {
      if (!l || typeof l !== "object") return [];
      const x = l as Record<string, unknown>;
      const at = Array.isArray(x.at) ? (x.at as unknown[]).map(num) : [];
      const px = num(x.x) ?? at[0];
      const py = num(x.y) ?? at[1];
      const text = str(x.text ?? x.label ?? x.name, 60);
      if (!text || px === undefined || py === undefined) return [];
      const side = x.side === "left" || x.side === "right" ? x.side : undefined;
      return [{ text, x: px, y: py, color: color(x.color), details: strList(x.details, 60, 3), side }];
    })
    .slice(0, 16);
  const points = strList(o.points, 240, 8);
  const parsed = illustrationSchema.safeParse({
    title: str(o.title, 120),
    icon: doodleName(o.icon),
    strokes,
    labels,
    explanation: str(o.explanation, 1200),
    points,
  });
  return parsed.success ? parsed.data : null;
}

/* ------------------------------- Path data ------------------------------- */

type Sub = { pts: P[]; closed: boolean };

/** Arc from the current point, per the SVG spec's endpoint parameterization. */
function arcPoints(p0: P, rx: number, ry: number, rot: number, large: boolean, sweep: boolean, p1: P): P[] {
  if (!rx || !ry) return [p1];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = (rot * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (p0.x - p1.x) / 2;
  const dy = (p0.y - p1.y) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num_ = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num_ / (den || 1)));
  const cxp = (k * rx * y1) / ry;
  const cyp = (-k * ry * x1) / rx;
  const cx = cos * cxp - sin * cyp + (p0.x + p1.x) / 2;
  const cy = sin * cxp + cos * cyp + (p0.y + p1.y) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = angle(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry);
  let dt = angle((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(6, Math.ceil((Math.abs(dt) * Math.max(rx, ry)) / 4));
  return Array.from({ length: n }, (_, i) => {
    const t = t1 + (dt * (i + 1)) / n;
    const ex = rx * Math.cos(t);
    const ey = ry * Math.sin(t);
    return { x: cos * ex - sin * ey + cx, y: sin * ex + cos * ey + cy };
  });
}

function curve(n: number, f: (t: number) => P): P[] {
  return Array.from({ length: n }, (_, i) => f((i + 1) / n));
}

/**
 * SVG path data (M L H V C S Q T A Z, absolute or relative) as polylines, one
 * per subpath. Unknown commands end the parse; whatever came before is kept.
 */
export function parsePath(d: string): Sub[] {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const subs: Sub[] = [];
  let cur: Sub | null = null;
  let p: P = { x: 0, y: 0 };
  let start: P = { x: 0, y: 0 };
  let lastCtrl: P | null = null;
  let lastQ: P | null = null;
  let cmd = "";
  let i = 0;
  const isCmd = (t: string) => /^[A-Za-z]$/.test(t);
  const n = () => {
    const t = tokens[i];
    if (t === undefined || isCmd(t)) throw new Error("end");
    i++;
    return Number(t);
  };
  const flag = () => {
    // Flags may be packed together ("A 5 5 0 10 20 20").
    const t = tokens[i];
    if (t === undefined || isCmd(t)) throw new Error("end");
    if (t.length > 1 && (t[0] === "0" || t[0] === "1") && !t.includes(".")) {
      tokens[i] = t.slice(1);
      return t[0] === "1";
    }
    i++;
    return Number(t) !== 0;
  };
  const lineTo = (q: P) => {
    if (!cur) {
      cur = { pts: [p], closed: false };
      subs.push(cur);
    }
    cur.pts.push(q);
    p = q;
  };
  try {
    while (i < tokens.length) {
      if (isCmd(tokens[i])) cmd = tokens[i++];
      else if (!cmd) break;
      const rel = cmd === cmd.toLowerCase();
      const o = rel ? p : { x: 0, y: 0 };
      const pt = () => {
        const x = n();
        const y = n();
        return { x: o.x + x, y: o.y + y };
      };
      switch (cmd.toUpperCase()) {
        case "M": {
          p = pt();
          start = p;
          cur = { pts: [p], closed: false };
          subs.push(cur);
          cmd = rel ? "l" : "L";
          lastCtrl = lastQ = null;
          break;
        }
        case "L":
          lineTo(pt());
          lastCtrl = lastQ = null;
          break;
        case "H":
          lineTo({ x: (rel ? p.x : 0) + n(), y: p.y });
          lastCtrl = lastQ = null;
          break;
        case "V":
          lineTo({ x: p.x, y: (rel ? p.y : 0) + n() });
          lastCtrl = lastQ = null;
          break;
        case "C":
        case "S": {
          const c1: P = cmd.toUpperCase() === "C" ? pt() : lastCtrl ? { x: 2 * p.x - lastCtrl.x, y: 2 * p.y - lastCtrl.y } : p;
          const c2 = pt();
          const e = pt();
          const a = p;
          const len = Math.hypot(e.x - a.x, e.y - a.y) + Math.hypot(c1.x - a.x, c1.y - a.y) + Math.hypot(c2.x - e.x, c2.y - e.y);
          for (const q of curve(Math.max(4, Math.ceil(len / 5)), (t) => ({
            x: (1 - t) ** 3 * a.x + 3 * (1 - t) ** 2 * t * c1.x + 3 * (1 - t) * t * t * c2.x + t ** 3 * e.x,
            y: (1 - t) ** 3 * a.y + 3 * (1 - t) ** 2 * t * c1.y + 3 * (1 - t) * t * t * c2.y + t ** 3 * e.y,
          })))
            lineTo(q);
          lastCtrl = c2;
          lastQ = null;
          break;
        }
        case "Q":
        case "T": {
          const c: P = cmd.toUpperCase() === "Q" ? pt() : lastQ ? { x: 2 * p.x - lastQ.x, y: 2 * p.y - lastQ.y } : p;
          const e = pt();
          const a = p;
          const len = Math.hypot(c.x - a.x, c.y - a.y) + Math.hypot(e.x - c.x, e.y - c.y);
          for (const q of curve(Math.max(4, Math.ceil(len / 5)), (t) => ({
            x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t * t * e.x,
            y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t * t * e.y,
          })))
            lineTo(q);
          lastQ = c;
          lastCtrl = null;
          break;
        }
        case "A": {
          const rx = n();
          const ry = n();
          const rot = n();
          const large = flag();
          const sweep = flag();
          const e = pt();
          for (const q of arcPoints(p, rx, ry, rot, large, sweep, e)) lineTo(q);
          lastCtrl = lastQ = null;
          break;
        }
        case "Z": {
          if (cur) {
            cur.closed = true;
            if (Math.hypot(p.x - start.x, p.y - start.y) > 0.5) cur.pts.push(start);
          }
          p = start;
          cur = null;
          lastCtrl = lastQ = null;
          cmd = "";
          break;
        }
        default:
          throw new Error("end");
      }
    }
  } catch {
    // Keep what parsed; a half-written path while streaming simply stops early.
  }
  return subs
    .filter((s) => s.pts.length > 1)
    .map((s) => {
      const a = s.pts[0];
      const b = s.pts.at(-1)!;
      return { pts: s.pts, closed: s.closed || (s.pts.length > 3 && Math.hypot(a.x - b.x, a.y - b.y) < 3) };
    });
}

/* --------------------------------- Build --------------------------------- */

const LABEL_W = 150;
const LABEL_GAP = 34;
/** Largest the picture is drawn, so labels and title still fit on the page. */
const PIC_MAX = 380;
const PIC_MAX_H = 560;
const LABEL_COLORS: InkColor[] = ["rose", "sky", "violet", "emerald", "amber"];

type Label = IllustrationSpec["labels"][number] & { i: number; ax: number; ay: number; lines: string[]; details: string[]; h: number; top: number };

/** Spreads label boxes apart along y, keeping each as close as it can to its anchor, within 0..maxH. */
function spread(labels: Label[], maxH: number, gap = 8) {
  labels.sort((a, b) => a.ay - b.ay);
  for (const l of labels) l.top = l.ay - l.h / 2;
  for (let k = 1; k < labels.length; k++) labels[k].top = Math.max(labels[k].top, labels[k - 1].top + labels[k - 1].h + gap);
  const last = labels.at(-1);
  if (last && last.top + last.h > maxH) {
    last.top = maxH - last.h;
    for (let k = labels.length - 2; k >= 0; k--) labels[k].top = Math.min(labels[k].top, labels[k + 1].top - labels[k].h - gap);
  }
  // Too many to fit: start from the top and let the column grow.
  if (labels[0] && labels[0].top < 0) {
    labels[0].top = 0;
    for (let k = 1; k < labels.length; k++) labels[k].top = Math.max(labels[k].top, labels[k - 1].top + labels[k - 1].h + gap);
  }
}

/** The labeled picture, starting at 0,0. */
function picture(spec: IllustrationSpec, seed: string) {
  const key = partKey(seed);
  const subs = spec.strokes.map((s) => parsePath(s.d));
  const all = subs.flat().flatMap((s) => s.pts);
  const anchors = spec.labels.map((l) => ({ x: l.x, y: l.y }));
  // Crop to what was actually drawn (plus the label anchors).
  const xs = [...all, ...anchors].map((q) => q.x);
  const ys = [...all, ...anchors].map((q) => q.y);
  const minX = xs.length ? Math.min(...xs) : 0;
  const minY = ys.length ? Math.min(...ys) : 0;
  const bw = Math.max(20, (xs.length ? Math.max(...xs) : ILLUSTRATION_BOX) - minX);
  const bh = Math.max(20, (ys.length ? Math.max(...ys) : ILLUSTRATION_BOX) - minY);
  const sides = spec.labels.length ? 2 : 0;
  const k = Math.min(PIC_MAX / bw, PIC_MAX_H / bh, 2.2);
  const picW = bw * k;
  const picH = bh * k;
  const leftCol = sides ? LABEL_W + LABEL_GAP : 0;
  const ox = leftCol;
  const oy = 12;
  const map = (q: P): P => ({ x: ox + (q.x - minX) * k, y: oy + (q.y - minY) * k });

  const parts: PageElement[] = [];
  spec.strokes.forEach((s, si) => {
    subs[si].forEach((sub, j) => {
      const sk = `s${si}:${j}`;
      const r = key.rand(sk);
      const pts = resample(sub.pts.map(map), 4);
      if (pts.length < 2) return;
      const style = { ...PEN, color: s.color ?? "ink", size: WIDTH_PX[s.width ?? "normal"] };
      parts.push(inkPart(key.id(sk), handStroke(r, pts, 0.55), style, sub.closed && s.fill ? s.fill : undefined));
    });
  });

  // Labels: each side's column sorted by its anchors' height, spread apart, with a leader line to the part.
  const centerX = ox + picW / 2;
  const labels: Label[] = spec.labels.map((l, i) => {
    const a = map(l);
    const lines = wrapWords(l.text, Math.floor((LABEL_W - 8) / (HAND_MD * HAND_CHAR)));
    const details = (l.details ?? []).flatMap((d) => wrapWords(d, Math.floor((LABEL_W - 8) / (HAND_SM * HAND_CHAR))));
    const h = handHeight(lines.length, HAND_MD) + (details.length ? handHeight(details.length, HAND_SM) : 0);
    return { ...l, i, ax: a.x, ay: a.y, lines, details, h, top: 0 };
  });
  const left = labels.filter((l) => (l.side ?? (l.ax < centerX ? "left" : "right")) === "left");
  const right = labels.filter((l) => !left.includes(l));
  // Keep the columns roughly even by moving the labels nearest the middle.
  const balance = (from: Label[], to: Label[]) => {
    while (from.length - to.length > 2) {
      const pick = from.filter((l) => !l.side).sort((a, b) => Math.abs(a.ax - centerX) - Math.abs(b.ax - centerX))[0];
      if (!pick) break;
      from.splice(from.indexOf(pick), 1);
      to.push(pick);
    }
  };
  balance(left, right);
  balance(right, left);
  const colH = Math.max(picH + oy, 60);
  spread(left, colH);
  spread(right, colH);
  const rightX = ox + picW + LABEL_GAP;

  for (const [col, onLeft] of [
    [left, true],
    [right, false],
  ] as const) {
    for (const l of col) {
      const c = l.color ?? LABEL_COLORS[l.i % LABEL_COLORS.length];
      const lk = `l${l.i}`;
      const r = key.rand(lk);
      const x = onLeft ? 0 : rightX;
      const textH = handHeight(l.lines.length, HAND_MD);
      parts.push(
        textPart(key.id(`${lk}:text`), x, l.top, LABEL_W, textH, { text: l.lines.join("\n"), color: c, size: "md", font: "hand" }),
      );
      if (l.details.length) {
        parts.push(textPart(key.id(`${lk}:details`), x, l.top + textH - 4, LABEL_W, handHeight(l.details.length, HAND_SM), { text: l.details.join("\n"), color: "ink", size: "sm", font: "hand" }));
      }
      // Leader line from beside the label's first line to a dot on the part.
      const lineW = Math.min(LABEL_W, Math.max(...l.lines.map((s) => s.length)) * HAND_MD * HAND_CHAR + 8);
      const from = { x: onLeft ? lineW + 6 : x - 6, y: l.top + HAND_MD * 0.7 };
      const to = { x: l.ax, y: l.ay };
      const mid = { x: (from.x + to.x) / 2 + jit(r, 6), y: (from.y + to.y) / 2 + jit(r, 6) };
      const path = Array.from({ length: 13 }, (_, t) => {
        const u = t / 12;
        return { x: (1 - u) ** 2 * from.x + 2 * (1 - u) * u * mid.x + u * u * to.x, y: (1 - u) ** 2 * from.y + 2 * (1 - u) * u * mid.y + u * u * to.y };
      });
      parts.push(inkPart(key.id(`${lk}:line`), handStroke(r, resample(path, 5), 0.4), { ...PEN, color: c, size: 1.5 }));
      const dot = Array.from({ length: 13 }, (_, t) => ({ x: to.x + Math.cos((t / 12) * Math.PI * 2.1) * 3.2, y: to.y + Math.sin((t / 12) * Math.PI * 2.1) * 3.2 }));
      parts.push(inkPart(key.id(`${lk}:dot`), handStroke(r, dot, 0.1), { ...PEN, color: c, size: 2.4 }, 0.9));
    }
  }

  let w = 0;
  let h = 0;
  for (const p of parts) {
    w = Math.max(w, p.x + p.w);
    h = Math.max(h, p.y + p.h);
  }
  // Labels sit in columns either side, so the block is as wide as both columns.
  if (sides) w = Math.max(w, rightX + LABEL_W);
  return { parts, w: Math.ceil(w + 6), h: Math.ceil(h + 10) };
}

/** The illustration with its title, explanation and points, as a ready-to-place block. */
export function buildIllustration(spec: IllustrationSpec, seed: string): BuiltDiagram {
  return framer(spec, seed).frame(picture(spec, seed));
}
