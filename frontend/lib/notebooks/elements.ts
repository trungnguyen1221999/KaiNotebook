import { z } from "zod";

import { isTemplateKey, type TemplateKey } from "@/lib/notebooks/templates";

/**
 * Things placed on a notebook page. Shared by the workspace (client) and the
 * save action (server). Geometry is in page pixels on an 816×1056 page.
 *
 * Line and arrow shapes store their start point in x/y and the offset to the
 * end point in w/h, so w and h may be negative for them.
 */

export const ELEMENT_TYPES = [
  "text",
  "sticky",
  "shape",
  "image",
  "file",
  "table",
  "link",
  "code",
  "equation",
  "list",
  "ink",
] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];

/* --------------------------------- Colors -------------------------------- */

export const INK_COLORS = ["ink", "violet", "sky", "rose", "amber", "emerald"] as const;
export type InkColor = (typeof INK_COLORS)[number];

/** `text-*` classes; SVG shapes draw with `currentColor`. */
export const INK_CLASS: Record<InkColor, string> = {
  ink: "text-zinc-900 dark:text-zinc-100",
  violet: "text-violet-600 dark:text-violet-400",
  sky: "text-sky-600 dark:text-sky-400",
  rose: "text-rose-600 dark:text-rose-400",
  amber: "text-amber-500 dark:text-amber-400",
  emerald: "text-emerald-600 dark:text-emerald-400",
};

/** Swatch classes for color pickers. */
export const INK_SWATCH: Record<InkColor, string> = {
  ink: "bg-zinc-900 dark:bg-zinc-100",
  violet: "bg-violet-500",
  sky: "bg-sky-500",
  rose: "bg-rose-500",
  amber: "bg-amber-400",
  emerald: "bg-emerald-500",
};

export const STICKY_COLORS = ["yellow", "pink", "blue", "green", "purple", "orange"] as const;
export type StickyColor = (typeof STICKY_COLORS)[number];

export const STICKY_CLASS: Record<StickyColor, string> = {
  yellow: "bg-amber-100 text-amber-950 dark:bg-amber-300/[0.16] dark:text-amber-50",
  pink: "bg-pink-100 text-pink-950 dark:bg-pink-300/[0.16] dark:text-pink-50",
  blue: "bg-sky-100 text-sky-950 dark:bg-sky-300/[0.16] dark:text-sky-50",
  green: "bg-emerald-100 text-emerald-950 dark:bg-emerald-300/[0.16] dark:text-emerald-50",
  purple: "bg-violet-100 text-violet-950 dark:bg-violet-300/[0.16] dark:text-violet-50",
  orange: "bg-orange-100 text-orange-950 dark:bg-orange-300/[0.16] dark:text-orange-50",
};

export const STICKY_SWATCH: Record<StickyColor, string> = {
  yellow: "bg-amber-200",
  pink: "bg-pink-200",
  blue: "bg-sky-200",
  green: "bg-emerald-200",
  purple: "bg-violet-200",
  orange: "bg-orange-200",
};

export const SHAPE_KINDS = ["rect", "ellipse", "line", "arrow"] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];

export const STROKE_WIDTHS = [2, 4, 7] as const;

/** Freehand drawing tools. Each stroke is one `ink` element. */
export const INK_TOOLS = ["pen", "pencil", "chalk", "highlighter"] as const;
export type InkTool = (typeof INK_TOOLS)[number];
export const TEXT_SIZES = { sm: 14, md: 18, lg: 28 } as const;
export type TextSize = keyof typeof TEXT_SIZES;
/** Font size of list items. */
export const LIST_FONT_SIZE = 16;

/**
 * Line metrics for text seated on a template's guides. The line height is the
 * smallest whole number of rules that fits the font, and `shift` moves the
 * text down so each baseline rests 4px above its rule (assuming a typical
 * ascent of ~0.95em in a ~1.2em content box).
 */
export function seatMetrics(seat: Seat, fontSize: number): { pitch: number; shift: number } | null {
  if (!seat.rule) return null;
  const pitch = seat.rule * Math.max(1, Math.ceil((fontSize * 1.1) / seat.rule));
  if (seat.sit === "row") return { pitch, shift: 0 };
  return { pitch, shift: Math.max(0, Math.round((pitch / 2 - 4 - 0.35 * fontSize) * 10) / 10) };
}
/** The handwriting face runs small, so hand text renders this much larger than its size. */
export const HAND_SCALE = 1.3;

/* ---------------------------------- Fonts --------------------------------- */

/** Faces text, lists and notes can be written in. Neat print handwriting is the default. */
export const TEXT_FONTS = ["print", "hand", "sans", "serif", "mono"] as const;
export type TextFont = (typeof TEXT_FONTS)[number];
export const DEFAULT_FONT: TextFont = "print";

/**
 * How each face renders: `scale` evens out how small or large it runs, `char`
 * is its average glyph width in em (for estimating wraps) and `leading` its
 * line height when not seated on a template's rules.
 */
export const FONT_META: Record<TextFont, { label: string; className: string; scale: number; char: number; leading: number }> = {
  hand: { label: "Handwritten", className: "font-hand", scale: HAND_SCALE, char: 0.42, leading: 1.25 },
  print: { label: "Print hand", className: "font-print", scale: 1.08, char: 0.47, leading: 1.3 },
  sans: { label: "Sans", className: "font-sans", scale: 1, char: 0.5, leading: 1.375 },
  serif: { label: "Serif", className: "font-serif", scale: 1.02, char: 0.5, leading: 1.4 },
  mono: { label: "Mono", className: "font-mono", scale: 0.92, char: 0.6, leading: 1.45 },
};

export const fontOf = (d: { font?: unknown }): TextFont =>
  (TEXT_FONTS as readonly unknown[]).includes(d.font) ? (d.font as TextFont) : DEFAULT_FONT;

/**
 * Rendered size for a base size in the element's face. On a template's rules
 * a larger face only grows to fill the rules the base size would use, so
 * handwriting never jumps to two rules per line.
 */
function fontPx(base: number, d: { font?: unknown } & Seat) {
  const px = base * FONT_META[fontOf(d)].scale;
  if (!d.rule) return px;
  const room = (d.rule * Math.max(1, Math.ceil((base * 1.1) / d.rule))) / 1.1;
  return Math.min(px, Math.max(base, room));
}

export const textFontSize = (d: ElementData["text"]) => fontPx(TEXT_SIZES[d.size], d);
export const listFontSize = (d: ElementData["list"]) => fontPx(LIST_FONT_SIZE, d);
export const STICKY_FONT_SIZE = 17;
export const NOTE_FONT_SIZE = 13.5;
export const stickyFontSize = (d: ElementData["sticky"]) => (d.note ? NOTE_FONT_SIZE : STICKY_FONT_SIZE) * FONT_META[fontOf(d)].scale;

/** A font size adjusted so wrap estimates made for a 0.5em-per-glyph face hold for this face. */
export const wrapSize = (d: { font?: unknown }, px: number) => (px * FONT_META[fontOf(d)].char) / 0.5;

/** Marker colors a text can be highlighted with, like a section heading swiped with a highlighter. */
export const MARK_COLORS = ["yellow", "green", "pink", "blue", "orange", "violet"] as const;
export type MarkColor = (typeof MARK_COLORS)[number];

export const CODE_LANGUAGES = [
  "typescript",
  "javascript",
  "tsx",
  "python",
  "csharp",
  "sql",
  "json",
  "bash",
  "css",
  "html",
  "yaml",
  "markdown",
  "diff",
] as const;

/* --------------------------------- Types --------------------------------- */

export type LinkPreview = {
  /** The URL after redirects. */
  url: string;
  kind: "page" | "video" | "image";
  title?: string;
  description?: string;
  siteName?: string;
  image?: string;
  favicon?: string;
  /** Player URL for embeddable videos (YouTube, Vimeo, Loom) or a direct video file. */
  embedUrl?: string;
  /** "iframe" for hosted players, "video" for a direct file. */
  embed?: "iframe" | "video";
};

export type ListItem = { id: string; text: string; checked?: boolean };

/**
 * How text sits on a template's guides, set when content is placed into a
 * template zone. `rule` is the guide pitch in px: lines are spaced to a whole
 * multiple of it, so wrapped lines keep landing on the paper's rules.
 * `sit: "line"` rests the baseline just above each rule (lined paper);
 * `"row"` centres each line in its row (to-do rows with printed markers).
 */
export type Seat = { rule?: number; sit?: "line" | "row" };

export type ElementData = {
  /**
   * `font` picks the face (handwriting when unset); `align` defaults to left.
   * `mark` swipes a highlighter behind the text, for headings.
   * `inverse` is light text for dark template areas; `fill` names the template
   * placeholder the element covers (the placeholder hides while it is on the page).
   */
  text: { text: string; color: InkColor; size: TextSize; font?: TextFont; mark?: MarkColor; align?: "center"; inverse?: boolean; fill?: string } & Seat;
  /** `note` makes it a quick note: compact, and attached to the elements it explains. */
  sticky: { text: string; color: StickyColor; font?: TextFont; note?: { for: string[] } };
  shape: { kind: ShapeKind; color: InkColor; stroke: number; fill: boolean };
  image: { key: string; name: string; mime: string; uploading?: boolean; localUrl?: string };
  file: { key: string; name: string; mime: string; size: number; uploading?: boolean };
  table: { rows: string[][] };
  link: { url: string; preview?: LinkPreview; status?: "loading" | "error" };
  code: { code: string; language: string; fill?: string };
  equation: { latex: string };
  list: { style: "bullet" | "number" | "check"; items: ListItem[]; font?: TextFont; color?: InkColor } & Seat;
  /**
   * A freehand stroke. `points` is a flat [x, y, pressure, …] list in a
   * vw×vh coordinate box that is stretched to the element's w×h, so moving
   * and resizing never rewrite the points. `color` is an InkColor (follows
   * the theme) or a custom `#rrggbb`. `fill` (0–1) tints the area the
   * stroke encloses in its own color, for the outlines of diagram nodes.
   */
  ink: { tool: InkTool; color: string; size: number; opacity: number; points: number[]; vw: number; vh: number; fill?: number };
};

type Geometry = { id: string; pageId: string; x: number; y: number; w: number; h: number; z: number };

export type ElementOf<T extends ElementType> = Geometry & { type: T; data: ElementData[T] };
export type PageElement = { [T in ElementType]: ElementOf<T> }[ElementType];

/** A user's change to one printed area of a page's template; kept by the backend, so the template's own design stays in the frontend. */
export type PageSlot = {
  /** Text shown instead of the template's default; empty shows nothing. */
  label?: string;
  /** The area was removed from this page. */
  hidden?: boolean;
  /** How far the area was dragged from where the template prints it, in page pixels. */
  x?: number;
  y?: number;
};

export type NotebookPage = { id: string; template: TemplateKey; /** Edits to the template's printed areas, by slot key (e.g. "ideas:2"). */ slots?: Record<string, PageSlot> };

/** Everything a notebook's pages contain. */
export type NotebookDoc = { pages: NotebookPage[]; elements: PageElement[] };

/** Elements that only exist locally until an upload finishes. */
export const isTransient = (el: PageElement) =>
  ((el.type === "image" || el.type === "file") && !!el.data.uploading) || (el.type === "link" && el.data.status === "loading");

/** Line-like shapes, whose w/h are a vector rather than a size. */
export const isLine = (el: PageElement): el is ElementOf<"shape"> =>
  el.type === "shape" && (el.data.kind === "line" || el.data.kind === "arrow");

/** Axis-aligned bounds of an element's stored geometry. */
export function bounds(el: Pick<PageElement, "x" | "y" | "w" | "h">) {
  return {
    x: Math.min(el.x, el.x + el.w),
    y: Math.min(el.y, el.y + el.h),
    w: Math.abs(el.w),
    h: Math.abs(el.h),
  };
}

/* --------------------------------- Assets -------------------------------- */

export const UPLOAD_LIMITS = { imageBytes: 10 * 1024 * 1024, fileBytes: 25 * 1024 * 1024 };
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"] as const;

/** A stable same-origin URL that redirects to a fresh signed URL for the object. */
export function assetUrl(key: string, download?: string) {
  const params = new URLSearchParams({ key });
  if (download) params.set("download", download);
  return `/api/assets?${params}`;
}

/* ------------------------------- Validation ------------------------------ */

const coord = z.number().finite().min(-100_000).max(100_000);

export const elementSchema = z.object({
  id: z.uuid(),
  pageId: z.uuid(),
  type: z.enum(ELEMENT_TYPES),
  x: coord,
  y: coord,
  w: coord,
  h: coord,
  z: z.number().int().min(-1_000_000).max(1_000_000),
  data: z
    .record(z.string(), z.unknown())
    .refine((d) => JSON.stringify(d).length <= 200_000, "Element is too large."),
});

export const saveSchema = z.object({
  notebookId: z.uuid(),
  /** The full ordered page list, sent only when pages changed. */
  pages: z
    .array(z.object({ id: z.uuid(), template: z.string().refine(isTemplateKey, "Unknown template.") }))
    .min(1)
    .max(500)
    .optional(),
  deletedPageIds: z.array(z.uuid()).max(500).default([]),
  upserts: z.array(elementSchema).max(2000).default([]),
  deletedElementIds: z.array(z.uuid()).max(5000).default([]),
});

export type SaveInput = z.input<typeof saveSchema>;

/* --------------------------- Typed element data -------------------------- */

const shortText = z.string().max(20_000);

/**
 * Strict data schemas for the element types that can be authored from text
 * (by the AI agent or by converting Markdown). Uploads and ink are excluded:
 * they need a file or a pointer stroke.
 */
export const elementDataSchemas = {
  text: z.object({
    text: shortText,
    color: z.enum(INK_COLORS),
    size: z.enum(["sm", "md", "lg"]),
    font: z.enum(TEXT_FONTS).optional(),
    mark: z.enum(MARK_COLORS).optional(),
    align: z.literal("center").optional(),
  }),
  sticky: z.object({ text: z.string().max(2_000), color: z.enum(STICKY_COLORS), font: z.enum(TEXT_FONTS).optional() }),
  shape: z.object({
    kind: z.enum(SHAPE_KINDS),
    color: z.enum(INK_COLORS),
    stroke: z.number().int().min(1).max(12),
    fill: z.boolean(),
  }),
  table: z.object({ rows: z.array(z.array(z.string().max(2_000)).min(1).max(12)).min(1).max(60) }),
  link: z.object({ url: z.url() }),
  code: z.object({ code: z.string().max(50_000), language: z.string().max(32) }),
  equation: z.object({ latex: z.string().max(5_000) }),
  list: z.object({
    style: z.enum(["bullet", "number", "check"]),
    items: z
      .array(z.object({ id: z.string().max(64), text: z.string().max(2_000), checked: z.boolean().optional() }))
      .min(1)
      .max(200),
    font: z.enum(TEXT_FONTS).optional(),
    color: z.enum(INK_COLORS).optional(),
  }),
} satisfies Partial<Record<ElementType, z.ZodType>>;

export type AuthorableType = keyof typeof elementDataSchemas;
export const AUTHORABLE_TYPES = Object.keys(elementDataSchemas) as AuthorableType[];
export const isAuthorable = (type: ElementType): type is AuthorableType => type in elementDataSchemas;
