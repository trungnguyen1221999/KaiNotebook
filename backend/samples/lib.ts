/**
 * What every sample notebook is built from: a page builder, layout helpers and the drawing glue. A notebook's own file (for example
 * clean-architecture.ts) lays its pages out with these and returns them; build.ts writes the JSON the API embeds.
 *
 * Everything is deterministic (ids and hand-drawn wobble come from fixed seeds), so building twice gives the same file.
 */
import { estimateHeight } from "@/components/workspace/element-factory";
import { derivedId } from "@/lib/notebooks/ids";
import type { ElementData, ElementType, PageElement } from "@/lib/notebooks/elements";
import { buildDiagram, coerceDiagram, scaleParts } from "../drawing-engine/src/diagram";
import { buildSketchnote, coerceSketchnote } from "../drawing-engine/src/sketchnote";

export const W = 816;
export const H = 1056;
export const M = 48;
export const CW = W - 2 * M;
/** A table grows past its estimate once its cells wrap, so what follows it keeps this much more room. */
export const AFTER_TABLE = 58;

export type Template = "Blank" | "Dotted" | "Grid" | "Lined";
export type SamplePage = { id: string; template: Template; elements: PageElement[] };
export type Sample = { id: string; order: number; key: string; art: string; title: string; emoji: string; cover: string; pages: SamplePage[] };

export class PageBuilder {
  readonly id: string;
  readonly elements: PageElement[] = [];
  private z = 1;
  private n = 0;

  constructor(
    notebookId: string,
    readonly key: string,
    readonly template: Template,
  ) {
    this.id = derivedId(notebookId, `page:${key}`);
  }

  /** Adds an element and returns it. `h` defaults to the layout's own height estimate for auto-height types. */
  add<T extends ElementType>(type: T, x: number, y: number, w: number, data: ElementData[T], h?: number): Extract<PageElement, { type: T }> {
    const height = h ?? estimateHeight({ type, data } as never, w);
    const el = { id: derivedId(this.id, `${type}:${this.n++}`), pageId: this.id, type, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(height), z: this.z++, data } as Extract<PageElement, { type: T }>;
    this.elements.push(el);
    return el;
  }

  /** A block of text. Returns the y just below it. */
  text(x: number, y: number, w: number, text: string, o: Partial<ElementData["text"]> = {}): number {
    const el = this.add("text", x, y, w, { text, color: "ink", size: "md", font: "print", ...o });
    return el.y + el.h;
  }

  /** A page title: big handwriting with a highlighter swipe. */
  title(text: string, mark: ElementData["text"]["mark"] = "yellow", y = 44): number {
    return this.text(M, y, CW, text, { size: "lg", font: "hand", mark });
  }

  /** A smaller heading with a highlighter swipe. */
  heading(x: number, y: number, w: number, text: string, mark: ElementData["text"]["mark"] = "violet", color: ElementData["text"]["color"] = "violet"): number {
    return this.text(x, y, w, text, { color, font: "hand", mark });
  }

  /** Adds already-built parts (a diagram, a sketchnote row) at an offset, on this page, on top of what is there. */
  place(parts: PageElement[], dx: number, dy: number) {
    for (const p of parts) {
      this.elements.push({ ...p, id: derivedId(this.id, `part:${this.n++}`), pageId: this.id, x: Math.round(p.x + dx), y: Math.round(p.y + dy), z: this.z++ } as PageElement);
    }
  }

  toJson(): SamplePage {
    return { id: this.id, template: this.template, elements: this.elements };
  }
}

export const item = (pageId: string, i: number, text: string, checked?: boolean) => ({ id: derivedId(pageId, `item:${i}:${text.slice(0, 12)}`), text, ...(checked === undefined ? {} : { checked }) });

/** The smallest box around parts, in their own coordinates. */
export function extent(parts: PageElement[]) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of parts) {
    x0 = Math.min(x0, p.x, p.x + p.w);
    y0 = Math.min(y0, p.y, p.y + p.h);
    x1 = Math.max(x1, p.x, p.x + p.w);
    y1 = Math.max(y1, p.y, p.y + p.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Puts a built drawing in a box: shrunk if it is too big, then centred. Returns the bottom of what was placed. */
export function fit(page: PageBuilder, parts: PageElement[], box: { x: number; y: number; w: number; h: number }): number {
  const e = extent(parts);
  const f = Math.min(1, box.w / e.w, box.h / e.h);
  const scaled = (f < 1 ? scaleParts(parts as never, f) : parts) as PageElement[];
  const s = extent(scaled);
  page.place(scaled, box.x + (box.w - s.w) / 2 - s.x, box.y + (box.h - s.h) / 2 - s.y);
  return box.y + (box.h + s.h) / 2;
}

/** A hand-drawn diagram from a spec (the same one the AI writes), as parts starting at 0,0. */
export function diagram(spec: unknown, seed: string, pick = 0): PageElement[] {
  const coerced = coerceDiagram(spec);
  if (!coerced) throw new Error(`The diagram "${seed}" could not be drawn.`);
  const built = buildDiagram(coerced, seed);
  return built.variants[Math.min(pick, built.variants.length - 1)] as PageElement[];
}

/** Stacks the rows of an illustrated sketchnote down a page, each shrunk to fit the width. Returns the bottom. */
export function sketchnote(page: PageBuilder, spec: unknown, seed: string, top = 28, gap = 10): number {
  const coerced = coerceSketchnote(spec);
  if (!coerced) throw new Error(`The sketchnote "${seed}" could not be drawn.`);
  let y = top;
  for (const row of buildSketchnote(coerced, seed)) {
    const e = extent(row);
    const f = Math.min(1, CW / e.w);
    const parts = f < 1 ? (scaleParts(row as never, f) as PageElement[]) : row;
    const s = extent(parts);
    page.place(parts, M + (CW - s.w) / 2 - s.x, y - s.y);
    y += s.h + gap;
  }
  return y;
}

/** Lines of a code block, so a block's text can be written as plain lines. */
export const lines = (...rows: string[]) => rows.join("\n");
