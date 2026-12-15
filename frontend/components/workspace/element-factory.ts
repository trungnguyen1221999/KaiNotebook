import type { AuthoredElement, Placement } from "@/lib/agent/protocol";
import { derivedId } from "@/lib/notebooks/ids";
import {
  FONT_META,
  bounds,
  fontOf,
  listFontSize,
  stickyFontSize,
  textFontSize,
  wrapSize,
  seatMetrics,
  type ElementData,
  type ElementOf,
  type ElementType,
  type NotebookDoc,
  type PageElement,
} from "@/lib/notebooks/elements";
import { parseMarkdown, stripInline } from "@/lib/notebooks/markdown";
import { TEMPLATE_GUIDES, matchHeading, zoneDef } from "@/lib/notebooks/template-guides";
import { baseTemplate, type PageTemplate } from "@/lib/notebooks/templates";
import { PAGE_HEIGHT, PAGE_WIDTH } from "@/components/workspace/page-surface";
import { placeInZones, type ZoneDraft } from "@/components/workspace/template-zones";

export const newId = () => crypto.randomUUID();

/** Default size of each element type. Auto-height types use `h` as a minimum. */
export const DEFAULT_SIZE: Record<ElementType, { w: number; h: number }> = {
  text: { w: 280, h: 32 },
  sticky: { w: 200, h: 200 },
  shape: { w: 180, h: 120 },
  image: { w: 360, h: 240 },
  file: { w: 300, h: 68 },
  table: { w: 480, h: 120 },
  link: { w: 380, h: 120 },
  code: { w: 520, h: 160 },
  equation: { w: 360, h: 80 },
  list: { w: 320, h: 40 },
  ink: { w: 0, h: 0 },
};

/** How an element can be resized from its selection frame. */
export type ResizeMode = "free" | "aspect" | "width" | "line" | "none";

export function resizeMode(el: PageElement): ResizeMode {
  switch (el.type) {
    case "shape":
      return el.data.kind === "line" || el.data.kind === "arrow" ? "line" : "free";
    case "image":
    case "ink":
      return "aspect";
    case "sticky":
      return "free";
    default:
      return "width";
  }
}

/** Types whose height follows their content. */
export const AUTO_HEIGHT = new Set<ElementType>(["text", "file", "table", "link", "code", "equation", "list"]);

/** Types with text the user types into, entered with double-click or Enter. */
export const EDITABLE = new Set<ElementType>(["text", "sticky", "table", "code", "equation", "list"]);

export function makeElement<T extends ElementType>(
  type: T,
  pageId: string,
  at: { x: number; y: number },
  data: ElementData[T],
  z: number,
  size: { w: number; h: number } = DEFAULT_SIZE[type],
): ElementOf<T> {
  return { id: newId(), pageId, type, x: at.x, y: at.y, w: size.w, h: size.h, z, data };
}

/** Top-left for an element of `size` centred on a point, kept on the page. */
export function centredAt(point: { x: number; y: number }, size: { w: number; h: number }) {
  return {
    x: Math.round(clamp(point.x - size.w / 2, 8, PAGE_WIDTH - Math.min(size.w, PAGE_WIDTH - 16) - 8)),
    y: Math.round(clamp(point.y - size.h / 2, 8, PAGE_HEIGHT - Math.min(size.h, PAGE_HEIGHT - 16) - 8)),
  };
}

/** Steps a new item down-right while another item already starts at the same spot, so repeated inserts don't stack exactly. */
export function freeSpot(doc: NotebookDoc, pageId: string, at: { x: number; y: number }) {
  const taken = doc.elements.filter((el) => el.pageId === pageId);
  const spot = { ...at };
  for (let i = 0; i < 20 && taken.some((el) => Math.abs(el.x - spot.x) < 12 && Math.abs(el.y - spot.y) < 12); i++) {
    spot.x += 24;
    spot.y += 24;
  }
  return spot;
}

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export const DEFAULT_DATA = {
  table: (): ElementData["table"] => ({
    rows: [
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
    ],
  }),
  code: (): ElementData["code"] => ({ code: "", language: "typescript" }),
  equation: (): ElementData["equation"] => ({ latex: "e^{i\\pi} + 1 = 0" }),
  list: (style: ElementData["list"]["style"]): ElementData["list"] => ({ style, items: [{ id: newId(), text: "" }] }),
};

/** Copies elements with fresh ids, onto `pageId` or (when null) each one's own page. */
export function cloneElements(els: PageElement[], pageId: string | null, offset: number, z: number): PageElement[] {
  const ids = new Map(els.map((el) => [el.id, newId()]));
  return [...els]
    .sort((a, b) => a.z - b.z)
    .map((el, i) => ({
      ...structuredClone(el),
      id: ids.get(el.id)!,
      pageId: pageId ?? el.pageId,
      x: el.x + offset,
      y: el.y + offset,
      z: z + i,
      ...(el.type === "list" ? { data: { ...el.data, items: el.data.items.map((it) => ({ ...it, id: newId() })) } } : {}),
      // A copied quick note stays attached only to what was copied with it.
      ...(el.type === "sticky" && el.data.note ? { data: { ...el.data, note: { for: el.data.note.for.flatMap((id) => ids.get(id) ?? []) } } } : {}),
    })) as PageElement[];
}

/* -------------------------------------------------------------------------- */
/* Authored content: Markdown → elements, sizes and free-space placement       */
/* -------------------------------------------------------------------------- */

export type Rect = { x: number; y: number; w: number; h: number };

/** Space kept around placed content and from the page edges. */
export const PLACE_GAP = 16;
const PAGE_MARGIN = 40;

/** Width an authored element should start at. */
export function authoredWidth(el: AuthoredElement): number {
  switch (el.type) {
    case "text":
      return el.data.size === "lg" ? 640 : 600;
    case "list":
      return 520;
    case "table":
      return Math.min(720, Math.max(320, (el.data.rows[0]?.length ?? 2) * 150));
    case "code":
      return 620;
    case "equation":
      return 460;
    case "sticky":
      return el.data.text.length > 160 ? 260 : 220;
    default:
      return DEFAULT_SIZE[el.type].w;
  }
}

/** Lines a run of text wraps to at a font size and width. */
function wrapLines(text: string, w: number, fontSize: number) {
  const perLine = Math.max(8, Math.floor((w - 12) / (fontSize * 0.5)));
  return text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0);
}

/**
 * A rough rendered height, used to lay out content before it exists in the
 * DOM. Auto-height elements grow to fit; `settleOverlaps` fixes any misses.
 */
export function estimateHeight(el: Pick<PageElement, "type" | "data">, w: number): number {
  switch (el.type) {
    case "text": {
      const d = el.data as ElementData["text"];
      const fs = textFontSize(d);
      const seat = seatMetrics(d, fs);
      const lines = wrapLines(d.text, w, wrapSize(d, fs));
      if (seat) return lines * seat.pitch;
      return Math.ceil(lines * fs * FONT_META[fontOf(d)].leading + 8);
    }
    case "list": {
      const d = el.data as ElementData["list"];
      const fs = listFontSize(d);
      const seat = seatMetrics(d, fs);
      const line = seat ? seat.pitch : Math.round(Math.max(24, fs * FONT_META[fontOf(d)].leading));
      const items = d.items.reduce((h, it) => h + wrapLines(it.text, w - 36, wrapSize(d, fs)) * line, 0);
      return seat ? items : items + (d.items.length - 1) * 6 + 8;
    }
    case "table": {
      const d = el.data as ElementData["table"];
      const colW = w / Math.max(1, d.rows[0]?.length ?? 1);
      return d.rows.reduce((h, r) => h + Math.max(1, ...r.map((c) => wrapLines(c, colW, 14))) * 19 + 17, 2);
    }
    case "code":
      return (el.data as ElementData["code"]).code.split("\n").length * 21 + 52;
    case "equation":
      return 64 + ((el.data as ElementData["equation"]).latex.split("\\\\").length - 1) * 30;
    case "sticky": {
      const d = el.data as ElementData["sticky"];
      const fs = stickyFontSize(d);
      // Quick notes are only as tall as their label and text. They grow to fit, so this leans short.
      if (d.note) return Math.ceil(wrapLines(d.text, w - 24, wrapSize(d, fs) * 0.75) * fs * 1.375 + 46);
      const lines = wrapLines(d.text, w - 32, wrapSize(d, fs));
      return Math.max(DEFAULT_SIZE.sticky.h, Math.ceil(lines * fs * 1.375 + 40));
    }
    case "link":
      return 260;
    default:
      return DEFAULT_SIZE[el.type].h;
  }
}

const textEl = (text: string, size: ElementData["text"]["size"] = "md", color: ElementData["text"]["color"] = "ink"): AuthoredElement => ({
  type: "text",
  data: { text, color, size },
});

const MARKDOWN_LINK = /\[[^\]]+\]\((https?:\/\/[^)\s]+)\)/gi;
const BARE_URL = /(?<![(\w])https?:\/\/[^\s)\]>]+/gi;

/** Web addresses in a piece of Markdown, in order: `[title](url)` links and bare urls. */
function linksIn(text: string): string[] {
  const urls = [...text.matchAll(MARKDOWN_LINK)].map((m) => m[1]);
  urls.push(...text.replace(MARKDOWN_LINK, "").matchAll(BARE_URL).map((m) => m[0].replace(/[.,;:!?]+$/, "")));
  return urls;
}

/** An authored element and where it should go. */
export type AuthoredPiece = { element: AuthoredElement; place: Placement };

/**
 * Converts an agent reply (Markdown) into notebook elements, top to bottom.
 * On a structured template, `##` headings that name one of the page's printed
 * sections send what follows into that section (the heading itself is
 * already printed, so it is dropped), and a leading `#` title goes on the
 * template's title line.
 */
export function markdownToPieces(markdown: string, template: PageTemplate = "blank"): AuthoredPiece[] {
  const guide = TEMPLATE_GUIDES[template];
  const out: AuthoredPiece[] = [];
  let body: string[] = [];
  let section: { zone?: string; slot?: string } = {};
  let titled = false;
  let entry = 0;
  const push = (element: AuthoredElement) => out.push({ element, place: { ...section } });
  // Elements are plain text, so a link in the reply becomes a link card (a page preview, or a playable video) after its block.
  const seen = new Set<string>();
  let links: string[] = [];
  const collect = (text: string) => links.push(...linksIn(text));
  const pushLinks = () => {
    for (const url of links) {
      if (seen.has(url)) continue;
      seen.add(url);
      push({ type: "link", data: { url, status: "loading" } });
    }
    links = [];
  };
  const flush = () => {
    if (body.length) push(textEl(body.join("\n\n")));
    body = [];
    pushLinks();
  };

  for (const b of parseMarkdown(markdown)) {
    switch (b.kind) {
      case "paragraph":
        collect(b.text);
        body.push(stripInline(b.text));
        break;
      case "heading": {
        flush();
        const text = stripInline(b.text);
        if (guide.zones.length) {
          const hit = matchHeading(template, text);
          if (hit && !(hit.zone === guide.titleZone && !hit.slot && b.level === 1)) {
            section = hit;
            break;
          }
          if (!titled && guide.titleZone && (b.level === 1 || !out.length)) {
            titled = true;
            out.push({ element: textEl(text, "lg"), place: { zone: guide.titleZone } });
            break;
          }
          // A sub-heading inside a section of cards starts a new card.
          const def = zoneDef(template, section.zone ?? guide.defaults[0]);
          if (def?.kind === "cells" && !section.slot?.match(/^[^#]/)) {
            section = { zone: def.id, slot: `#${++entry}` };
            push(textEl(text, "md", "violet"));
            break;
          }
        }
        push(textEl(text, b.level === 3 ? "md" : "lg", b.level === 3 ? "violet" : "ink"));
        break;
      }
      case "list":
        flush();
        push({
          type: "list",
          data: {
            style: b.style,
            items: b.items.map((it) => ({
              id: newId(),
              text: `${"  ".repeat(it.depth)}${stripInline(it.text)}`,
              ...(b.style === "check" ? { checked: !!it.checked } : {}),
            })),
          },
        });
        b.items.forEach((it) => collect(it.text));
        pushLinks();
        break;
      case "table":
        flush();
        push({ type: "table", data: { rows: b.rows.map((r) => r.map(stripInline)) } });
        b.rows.forEach((r) => r.forEach(collect));
        pushLinks();
        break;
      case "code":
        flush();
        if (b.code.trim()) push({ type: "code", data: { code: b.code, language: b.language } });
        break;
      case "equation":
        flush();
        if (b.latex.trim()) push({ type: "equation", data: { latex: b.latex } });
        break;
      case "quote":
        flush();
        push({ type: "sticky", data: { text: stripInline(b.text).slice(0, 2_000), color: "yellow" } });
        collect(b.text);
        pushLinks();
        break;
    }
  }
  flush();
  return out;
}

/** Markdown to elements, ignoring any template. */
export function markdownToAuthored(markdown: string): AuthoredElement[] {
  return markdownToPieces(markdown).map((p) => p.element);
}

const overlaps = (a: Rect, b: Rect, gap = 0) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** Boxes taken on a page, using rendered sizes when the element is on screen. */
export function occupiedRects(doc: NotebookDoc, pageId: string, measure?: (el: PageElement) => Rect | null, skip?: ReadonlySet<string>): Rect[] {
  return doc.elements
    .filter((el) => el.pageId === pageId && !skip?.has(el.id))
    .map((el) => measure?.(el) ?? bounds(el));
}

/**
 * The first spot (top to bottom, then left to right) where a `size` box fits
 * on the page without touching anything in `taken`. `prefer` is tried first.
 */
export function findFreeSpot(taken: Rect[], size: { w: number; h: number }, prefer?: { x: number; y: number }): { x: number; y: number } | null {
  const w = Math.min(size.w, PAGE_WIDTH - PAGE_MARGIN * 2);
  const h = size.h;
  const fits = (x: number, y: number) =>
    x >= PAGE_MARGIN / 2 &&
    y >= PAGE_MARGIN / 2 &&
    x + w <= PAGE_WIDTH - PAGE_MARGIN / 2 &&
    y + h <= PAGE_HEIGHT - PAGE_MARGIN / 2 &&
    !taken.some((r) => overlaps({ x, y, w, h }, r, PLACE_GAP));

  if (prefer && fits(Math.round(prefer.x), Math.round(prefer.y))) return { x: Math.round(prefer.x), y: Math.round(prefer.y) };
  const step = 8;
  for (let y = PAGE_MARGIN; y + h <= PAGE_HEIGHT - PAGE_MARGIN / 2; y += step) {
    for (let x = PAGE_MARGIN; x + w <= PAGE_WIDTH - PAGE_MARGIN / 2; x += step) {
      if (fits(x, y)) return { x, y };
    }
  }
  return null;
}

/** Full-width empty bands on a page, largest first; a cheap map of free space for the agent. */
export function freeBands(taken: Rect[]): Rect[] {
  const sorted = [...taken].sort((a, b) => a.y - b.y);
  const bands: Rect[] = [];
  let cursor = PAGE_MARGIN / 2;
  for (const r of sorted) {
    if (r.y - cursor >= 60) bands.push({ x: PAGE_MARGIN / 2, y: Math.round(cursor), w: PAGE_WIDTH - PAGE_MARGIN, h: Math.round(r.y - cursor - PLACE_GAP) });
    cursor = Math.max(cursor, r.y + r.h + PLACE_GAP);
  }
  if (PAGE_HEIGHT - PAGE_MARGIN / 2 - cursor >= 60) {
    bands.push({ x: PAGE_MARGIN / 2, y: Math.round(cursor), w: PAGE_WIDTH - PAGE_MARGIN, h: Math.round(PAGE_HEIGHT - PAGE_MARGIN / 2 - cursor) });
  }
  return bands.sort((a, b) => b.h - a.h).slice(0, 8);
}

export type PlacementDraft = {
  el: PageElement;
  /** True when the author gave a position: the draft keeps its place relative to the others in its group. */
  anchored: boolean;
  /** Template zone (and row or cell) to write into, from `TEMPLATE_GUIDES`. */
  zone?: string;
  slot?: string;
};

/**
 * Elements that move as one unit (a hand-drawn diagram with its title and
 * explanation). `variants` are alternative arrangements, most compact first;
 * the first one that fits in free space is used.
 */
export type PlacementBlock = { block: string; variants: PageElement[][] };

export type PlacementItem = PlacementDraft | PlacementBlock;

export type PlacementResult = {
  elements: PageElement[];
  newPages: { id: string; afterPageId: string }[];
  /** Elements placed inside blocks; they keep their layout when overlaps are settled. */
  blockIds: Set<string>;
};

const isBlock = (item: PlacementItem): item is PlacementBlock => "block" in item;

function groupBox(els: PageElement[]) {
  const boxes = els.map(bounds);
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

/**
 * Places new elements on `pageId` without covering anything, in the order
 * given. Blocks (diagrams) move as one unit into free space: anywhere on the
 * page they fit, preferring the spot under the previous item. Anchored
 * drafts form one such block where the first of them appears. Everything
 * else stacks top to bottom. Content that doesn't fit flows onto new pages
 * inserted after `pageId`; their ids derive from the content, so placing the
 * same items again gives the same result.
 */
export function placeDrafts(doc: NotebookDoc, pageId: string, items: PlacementItem[], measure?: (el: PageElement) => Rect | null): PlacementResult {
  const placed: PageElement[] = [];
  const newPages: PlacementResult["newPages"] = [];
  const blockIds = new Set<string>();
  let page = pageId;
  let taken = occupiedRects(doc, page, measure);
  let z = topZ(doc, page);

  const overflowPage = (seed: string) => {
    const id = derivedId(seed, `page:${newPages.length}`);
    newPages.push({ id, afterPageId: newPages.at(-1)?.id ?? pageId });
    page = id;
    taken = [];
    z = 0;
  };

  const put = (el: PageElement, at: { x: number; y: number }) => {
    const moved = { ...el, pageId: page, x: at.x, y: at.y, z: z++ } as PageElement;
    placed.push(moved);
    taken.push(bounds(moved));
    return moved;
  };

  // On a templated page, written content goes into the paper's sections and lines first.
  const template = baseTemplate(doc.pages.find((p) => p.id === pageId)?.template ?? "blank");
  let rest: PlacementItem[] = items;
  if (TEMPLATE_GUIDES[template].zones.length) {
    const writable = items.filter((d): d is PlacementDraft => !isBlock(d) && !d.anchored);
    const zoneZ = new Map<string, number>([[pageId, z]]);
    const chain = [pageId];
    const zoned = placeInZones({
      template,
      pageId,
      drafts: writable.map((d): ZoneDraft => ({ el: d.el, zone: d.zone, slot: d.slot })),
      occupied: (pid) => (pid === pageId ? taken : []),
      nextPage: (pid) => {
        const i = chain.indexOf(pid);
        if (i >= 0 && i < chain.length - 1) return chain[i + 1];
        const id = derivedId(writable[0]?.el.id ?? pageId, `page:${newPages.length}`);
        newPages.push({ id, afterPageId: chain.at(-1)! });
        chain.push(id);
        return id;
      },
      nextZ: (pid) => {
        const n = zoneZ.get(pid) ?? 0;
        zoneZ.set(pid, n + 1);
        return n;
      },
      estimate: (el, w) => estimateHeight(el, w),
    });
    for (const el of zoned.placed) {
      placed.push(el);
      if (el.pageId === pageId) taken.push(bounds(el));
    }
    z = zoneZ.get(pageId) ?? z;
    // Whatever the template has no place for (stickies, links, diagrams) floats in free space as before.
    const left = new Set(zoned.rest.map((d) => d.el.id));
    const leftEls = new Map(zoned.rest.map((d) => [d.el.id, d.el]));
    rest = items.flatMap((item) => {
      if (isBlock(item) || item.anchored) return [item];
      return left.has(item.el.id) ? [{ ...item, el: leftEls.get(item.el.id)! }] : [];
    });
    // Remainders split off during zone placement have fresh ids.
    for (const d of zoned.rest) if (!items.some((i) => !isBlock(i) && i.el.id === d.el.id)) rest.push({ el: d.el, anchored: false });
  }

  // Legacy diagrams (shapes with x/y) become one block at the first anchored draft.
  const anchored = rest.filter((d): d is PlacementDraft => !isBlock(d) && d.anchored);
  const ordered: (PlacementItem & { prefer?: boolean })[] = [];
  for (const item of rest) {
    if (!isBlock(item) && item.anchored) {
      if (item === anchored[0]) ordered.push({ block: item.el.id, variants: [[...anchored].sort((a, b) => a.el.z - b.el.z).map((d) => d.el)], prefer: true });
    } else ordered.push(item);
  }

  let previous: Rect | null = null;
  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i];
    if (isBlock(item)) {
      const variants = item.variants.filter((v) => v.length);
      if (!variants.length) continue;
      const below = previous ? { x: PAGE_MARGIN, y: previous.y + previous.h + PLACE_GAP * 2 } : undefined;
      let chosen: { els: PageElement[]; box: Rect; at: { x: number; y: number } } | null = null;
      for (const els of variants) {
        const box = groupBox(els);
        const at = findFreeSpot(taken, box, item.prefer ? box : below);
        if (at) {
          chosen = { els, box, at };
          break;
        }
      }
      if (!chosen) {
        // Too big for what's left: start a fresh page and give the block the top of it.
        overflowPage(item.block);
        const els = variants.at(-1)!;
        const box = groupBox(els);
        chosen = { els, box, at: { x: Math.max(PAGE_MARGIN / 2, Math.round((PAGE_WIDTH - box.w) / 2)), y: PAGE_MARGIN } };
      }
      const dx = chosen.at.x - chosen.box.x;
      const dy = chosen.at.y - chosen.box.y;
      for (const el of chosen.els) {
        put(el, { x: el.x + dx, y: el.y + dy });
        blockIds.add(el.id);
      }
      previous = { x: chosen.at.x, y: chosen.at.y, w: chosen.box.w, h: chosen.box.h };
      continue;
    }

    const d = item;
    const size = { w: Math.abs(d.el.w), h: Math.abs(d.el.h) };
    const below = previous ? { x: previous.x, y: previous.y + previous.h + PLACE_GAP } : undefined;
    let at = findFreeSpot(taken, size, below);
    if (!at) {
      // Long text and lists fill what is left of the page and carry on at the top of the next one.
      const start = below ?? { x: PAGE_MARGIN, y: taken.reduce((y, r) => Math.max(y, r.y + r.h + PLACE_GAP), PAGE_MARGIN) };
      const parts = splitToFit(d.el, roomBelow(taken, start, size.w));
      if (parts) {
        const spot = findFreeSpot(taken, { w: size.w, h: Math.abs(parts.head.h) }, start);
        if (spot) {
          put(parts.head, spot);
          ordered.splice(i + 1, 0, { el: parts.tail, anchored: false });
          overflowPage(d.el.id);
          previous = null;
          continue;
        }
      }
      overflowPage(d.el.id);
      at = findFreeSpot(taken, size) ?? { x: PAGE_MARGIN, y: PAGE_MARGIN };
    }
    previous = bounds(put(d.el, at));
  }

  return { elements: placed, newPages, blockIds };
}

/** Free height straight down from `start` in a column `w` wide, before the next element or the page's end. */
function roomBelow(taken: Rect[], start: { x: number; y: number }, w: number) {
  let bottom = PAGE_HEIGHT - PAGE_MARGIN / 2;
  for (const r of taken) {
    if (r.x < start.x + w + PLACE_GAP && start.x < r.x + r.w + PLACE_GAP && r.y + r.h > start.y) bottom = Math.min(bottom, r.y - PLACE_GAP);
  }
  return bottom - start.y;
}

/**
 * Splits text or a list so its first part is at most `room` tall: lists
 * between items, text between words (preferring line breaks). The rest keeps
 * the same style and continues as a new element. Null when it can't split.
 */
export function splitToFit(el: PageElement, room: number): { head: PageElement; tail: PageElement } | null {
  if (room < 72) return null;
  const w = Math.abs(el.w);
  const fits = (candidate: PageElement) => estimateHeight(candidate, w) <= room;
  const piece = (data: object, id: string) => {
    const next = { ...el, id, data: { ...el.data, ...data } } as PageElement;
    return { ...next, h: estimateHeight(next, w) } as PageElement;
  };
  const tailId = derivedId(el.id, "continued");

  if (el.type === "list" && el.data.items.length > 1) {
    let k = 0;
    while (k < el.data.items.length - 1 && fits(piece({ items: el.data.items.slice(0, k + 1) }, el.id))) k++;
    if (!k) return null;
    return { head: piece({ items: el.data.items.slice(0, k) }, el.id), tail: piece({ items: el.data.items.slice(k) }, tailId) };
  }
  if (el.type === "text") {
    const tokens = el.data.text.split(/(\s+)/);
    let k = 0;
    let lastBreak = 0;
    while (k < tokens.length - 1 && fits(piece({ text: tokens.slice(0, k + 1).join("").trimEnd() }, el.id))) {
      k++;
      if (tokens[k - 1].includes("\n")) lastBreak = k;
    }
    // Break at the end of a paragraph when one is reasonably close.
    if (lastBreak > k * 0.6) k = lastBreak;
    const head = tokens.slice(0, k).join("").trimEnd();
    const tail = tokens.slice(k).join("").trimStart();
    if (!head || !tail) return null;
    return { head: piece({ text: head }, el.id), tail: piece({ text: tail }, tailId) };
  }
  return null;
}

/**
 * After new content renders, pushes any new element that grew into another
 * one down below it. Returns the moves to apply, or none when nothing overlaps.
 */
export function settleOverlaps(doc: NotebookDoc, ids: ReadonlySet<string>, measure: (el: PageElement) => Rect | null): Map<string, number> {
  const moves = new Map<string, number>();
  const byPage = new Map<string, PageElement[]>();
  for (const el of doc.elements) if (ids.has(el.id)) byPage.set(el.pageId, [...(byPage.get(el.pageId) ?? []), el]);

  for (const [pageId, fresh] of byPage) {
    const others = doc.elements.filter((el) => el.pageId === pageId && !ids.has(el.id)).map((el) => measure(el) ?? bounds(el));
    const done: Rect[] = [];
    for (const el of [...fresh].sort((a, b) => bounds(a).y - bounds(b).y)) {
      const r = { ...(measure(el) ?? bounds(el)) };
      const startY = r.y;
      // Text seated on a template's rules moves in whole lines so it stays on them.
      const rule = el.type === "text" || el.type === "list" ? el.data.rule : undefined;
      for (let guard = 0; guard < 50; guard++) {
        const hit = [...others, ...done].find((o) => overlaps(r, o));
        if (!hit) break;
        r.y = hit.y + hit.h + (rule ? 0 : PLACE_GAP);
        if (rule) r.y = startY + Math.ceil((r.y - startY) / rule) * rule;
      }
      if (r.y !== startY) moves.set(el.id, el.y + (r.y - startY));
      done.push(r);
    }
  }
  return moves;
}

function topZ(doc: NotebookDoc, pageId: string) {
  let z = 0;
  for (const el of doc.elements) if (el.pageId === pageId && el.z >= z) z = el.z + 1;
  return z;
}
