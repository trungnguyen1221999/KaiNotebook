import "server-only";

import { z } from "zod";
import type { ChatCompletionFunctionTool } from "openai/resources/chat/completions";

import type { AgentOp, AuthoredElement, ContextElement, Placement } from "@/lib/agent/protocol";
import {
  AUTHORABLE_TYPES,
  INK_COLORS,
  MARK_COLORS,
  TEXT_FONTS,
  SHAPE_KINDS,
  STICKY_COLORS,
  elementDataSchemas,
  isAuthorable,
  type AuthorableType,
  type ElementType,
} from "@/lib/notebooks/elements";
import { DIAGRAM_LAYOUTS, EDGE_STYLES, NODE_SHAPES, coerceDiagram, parsePartialJson, type DiagramSpec } from "@/lib/notebooks/diagram";
import { DOODLE_NAMES } from "@/lib/notebooks/doodles";
import { coerceIllustration } from "@/lib/notebooks/illustration";
import { coerceSketchnote } from "@/lib/notebooks/sketchnote";
import { codeLanguage } from "@/lib/notebooks/markdown";
import { TEMPLATE_KEYS } from "@/lib/notebooks/templates";

/**
 * Write-mode tools. The model sees flat, forgiving inputs; each call is
 * normalised into element data and checked against `elementDataSchemas`
 * before it becomes an op for the client.
 */

const geometry = {
  x: z.number().min(0).max(816).optional().describe("Preferred left edge in page pixels (page is 816 wide). Omit to let the notebook pick free space."),
  y: z.number().min(0).max(1056).optional().describe("Preferred top edge in page pixels (page is 1056 tall)."),
  w: z.number().min(-816).max(816).optional().describe("Width in pixels. For line/arrow shapes, the x offset from start to end point."),
  h: z.number().min(-1056).max(1056).optional().describe("Height in pixels (shapes and stickies). For line/arrow shapes, the y offset to the end point."),
};

const content = {
  text: z.string().optional().describe("text / sticky: the text. Plain text, no Markdown."),
  color: z
    .string()
    .optional()
    .describe(`text / shape: one of ${INK_COLORS.join(", ")}. sticky: one of ${STICKY_COLORS.join(", ")}.`),
  size: z.enum(["sm", "md", "lg"]).optional().describe("text: font size. lg for titles, md for body, sm for captions."),
  font: z
    .enum(TEXT_FONTS)
    .optional()
    .describe("text / list / sticky: typeface. Omit for neat print handwriting (the default, best for notes). hand = loose cursive handwriting; sans / serif / mono only when the user asks."),
  highlight: z
    .enum(MARK_COLORS)
    .optional()
    .describe("text: swipe a highlighter marker behind the text, for section headings. Vary colors between sections."),
  style: z.enum(["bullet", "number", "check"]).optional().describe("list: bullet, numbered or checklist."),
  items: z
    .array(z.union([z.string(), z.object({ text: z.string(), checked: z.boolean().optional() })]))
    .optional()
    .describe("list: the items, in order."),
  list_color: z.enum(INK_COLORS).optional().describe("list: ink color of the items."),
  rows: z.array(z.array(z.string())).optional().describe("table: rows of cells; the first row is the header."),
  code: z.string().optional().describe("code: source code."),
  language: z.string().optional().describe("code: language, e.g. typescript, python, sql, bash."),
  latex: z.string().optional().describe("equation: LaTeX for a display equation, without $$ delimiters."),
  kind: z.enum(SHAPE_KINDS).optional().describe("shape: rect, ellipse, line or arrow. Use with text elements to draw diagrams."),
  fill: z.boolean().optional().describe("shape: fill rect/ellipse with a soft tint."),
  url: z.string().optional().describe("link: an http(s) URL."),
};

const addElementInput = z.object({
  page_id: z.string().optional().describe("Page to add to: the current page id (default), another page id, or a page_id returned by create_page."),
  type: z.enum(AUTHORABLE_TYPES),
  zone: z
    .string()
    .max(32)
    .optional()
    .describe("Printed section of the page template to write into (an id from the template zones in the page context, e.g. key-points, todo, schedule). Text is then written on that section's lines. Omit on blank pages."),
  slot: z
    .string()
    .max(32)
    .optional()
    .describe('Row or cell inside the zone: a weekday ("Monday"), a day of the month ("12"), an hour in 24h ("14"), or a card number ("3"). Give every element of one card the same slot. Omit to use the next free one.'),
  ...content,
  ...geometry,
});

const updateElementInput = z.object({
  id: z.string().describe("Id of an element on the current page, or one you added in this run."),
  ...content,
  ...geometry,
});

const deleteElementInput = z.object({ id: z.string() });

const createPageInput = z.object({
  template: z.enum(TEMPLATE_KEYS as [string, ...string[]]).optional().describe("Paper template; omit to use the notebook's default."),
});

const drawDiagramInput = z.object({
  page_id: z.string().optional().describe("Page to draw on: the current page id (default), another page id, or a page_id from create_page."),
  title: z.string().optional().describe("Short heading shown above the drawing with a highlighter swipe, e.g. 'How DNS resolution works'."),
  icon: z.enum(DOODLE_NAMES).optional().describe("A doodle drawn beside the title."),
  layout: z
    .enum(DIAGRAM_LAYOUTS)
    .describe(
      "flow-down: process/flowchart/hierarchy top to bottom. flow-right: short pipelines (≤4 steps) left to right. mindmap: one central idea with branches. cycle: a loop of stages. timeline: events in order. grid: an illustrated overview — rows of icon cards (concepts, parts, types, principles, pros/cons) with no arrows needed.",
    ),
  nodes: z
    .array(
      z.object({
        id: z.string().describe("Short unique id, e.g. 'a', 'login'."),
        label: z.string().describe("1–6 words. Keep labels short; details go in explanation or points."),
        shape: z
          .enum(NODE_SHAPES)
          .optional()
          .describe("rounded (default for steps), box, ellipse (start/end, ideas), circle, diamond (decisions), cloud (thought bubble: concepts, ideas in a flow), note (taped sticky-paper card: grouped ideas, key facts), none (no outline: just icon + label, for illustration cards)."),
        color: z.enum(INK_COLORS).optional().describe("Ink color. Give every node one; nodes in the same group or stage share a color."),
        icon: z.enum(DOODLE_NAMES).optional().describe("A hand-drawn doodle above the label that pictures the idea. Use on most nodes in grid and mindmap layouts."),
        highlight: z.boolean().optional().describe("Marks the key node with a highlighter scribble (the mind map centre by default)."),
        details: z
          .array(z.string())
          .optional()
          .describe("1–4 tiny bullet notes written inside the card under the label (2–4 words each), e.g. label 'Topics' with details ['main topics', 'sub sections']. Makes boxes explain themselves."),
      }),
    )
    .describe("2–14 nodes reads best; at most 24. In timeline, cycle and grid layouts, list nodes in order."),
  edges: z
    .array(
      z.object({
        from: z.string(),
        to: z.string(),
        label: z.string().optional().describe("1–3 words, e.g. 'yes', 'no', 'calls'."),
        style: z.enum(EDGE_STYLES).optional().describe("arrow (default), line, or both (two-way)."),
      }),
    )
    .optional()
    .describe("Connections by node id. Timelines ignore edges; cycles connect nodes in order when edges are omitted; mind maps connect to the centre when omitted; grids usually have none."),
  explanation: z.string().optional().describe("1–3 plain sentences explaining what the diagram shows. Written by hand beside or under the drawing."),
  points: z.array(z.string()).optional().describe("2–5 key takeaways or what each part means, shown as bullets with the diagram."),
});

const visualInput = z.object({
  layout: drawDiagramInput.shape.layout,
  nodes: drawDiagramInput.shape.nodes.describe("2–8 nodes: a panel is half a page wide. Labels 1–4 words."),
  edges: drawDiagramInput.shape.edges,
});

const drawSketchnoteInput = z.object({
  page_id: z.string().optional().describe("Page to start on: the current page id (default) or a page_id from create_page. It continues onto new pages by itself."),
  title: z.string().describe("Big hand-lettered page title with a marker swipe, e.g. '7 Note-Taking Methods for Better Memory'."),
  subtitle: z.string().optional().describe("A short friendly tagline under the title, e.g. 'Smart notes. Strong memory. Better you.'"),
  icon: z.enum(DOODLE_NAMES).optional().describe("A doodle beside the title."),
  numbered: z.boolean().optional().describe("Number badges on section headings (default true). Turn off when order does not matter."),
  sections: z
    .array(
      z.object({
        heading: z.string().describe("Section heading, 1–4 words, e.g. 'The Cornell Method'. Shown with a number badge and a colored highlighter."),
        icon: z.enum(DOODLE_NAMES).optional().describe("A doodle drawn at the top right of the panel that pictures this section."),
        color: z.enum(INK_COLORS).optional().describe("The panel's color (frame, highlighter, badge, caption). Use a different color for each neighbouring section."),
        wide: z.boolean().optional().describe("Span the full page width (for a big drawing, a wide table or the key section). Most sections are half width, two per row."),
        visual: visualInput
          .optional()
          .describe("The section's mini drawing: a mindmap, a grid of note cards with details, a cycle of clouds, a short flow, a timeline. Almost every section should have one."),
        table: z
          .array(z.array(z.string()))
          .optional()
          .describe("A hand-ruled table: first row is the header, up to 5 columns and 6 rows, 1–4 words per cell. For comparisons, charting, pros/cons."),
        text: z.string().optional().describe("1–2 plain sentences explaining the idea in your own words."),
        points: z.array(z.string()).optional().describe("2–4 short bullet notes (3–8 words each): how it works, when to use it, examples."),
        callout: z.string().optional().describe("A sticky note in the panel: a tip, memory trick, definition or key fact (under 18 words)."),
        caption: z.string().optional().describe("A one-line colored handwritten caption at the bottom, e.g. 'Best for lectures & detailed notes'."),
      }),
    )
    .describe("3–7 sections in reading order. Each is a framed panel; half-width panels pair up two per row."),
  takeaway: z.string().optional().describe("A closing one-liner in a banner at the bottom, e.g. 'Good notes today, better memory tomorrow.'"),
});

const drawIllustrationInput = z.object({
  page_id: z.string().optional().describe("Page to draw on: the current page id (default) or a page_id from create_page."),
  title: z.string().optional().describe("Heading above the picture, e.g. 'Parts of the Human Heart'."),
  icon: z.enum(DOODLE_NAMES).optional().describe("A doodle beside the title."),
  strokes: z
    .array(
      z.object({
        d: z
          .string()
          .describe("SVG path data in a 400×400 box (origin top-left), e.g. 'M 200 80 C 260 20 360 90 300 200 Z'. Commands M L H V C S Q T A Z. One shape or line per stroke."),
        color: z.enum(INK_COLORS).optional().describe("Pen color. Outlines of the main object are usually ink; color each part by what it is (rose = oxygen-rich blood, sky = oxygen-poor, emerald = plant tissue…)."),
        fill: z.number().optional().describe("Soft tint inside a closed shape, 0.1–0.5. Use it to color regions (chambers, petals, layers)."),
        width: z.enum(["thin", "normal", "bold"]).optional().describe("bold for the main outline, normal for parts, thin for inner detail, texture and shading lines."),
      }),
    )
    .describe("15–60 strokes, drawn back to front: big body shapes first (with fill), then parts on top, then fine detail lines. The picture must look like the real thing, in correct proportions and positions."),
  labels: z
    .array(
      z.object({
        text: z.string().describe("Part name, 1–3 words, e.g. 'Left ventricle'."),
        x: z.number().describe("x of the point on the part this label names, in the same 400×400 box. Must lie on/inside that part."),
        y: z.number().describe("y of that point."),
        color: z.enum(INK_COLORS).optional(),
        details: z.array(z.string()).optional().describe("0–2 tiny notes on its function (2–5 words each), e.g. ['pumps blood to body']."),
        side: z.enum(["left", "right"]).optional().describe("Column for the label; omit to use the side the part is on."),
      }),
    )
    .describe("4–12 labels. The notebook writes them in columns either side of the picture with leader lines and a dot on each part."),
  explanation: z.string().optional().describe("1–3 sentences on how the parts work together."),
  points: z.array(z.string()).optional().describe("2–5 key facts or a short 'how it works' sequence."),
});

function tool(name: string, description: string, schema: z.ZodType): ChatCompletionFunctionTool {
  const parameters = z.toJSONSchema(schema) as Record<string, unknown>;
  delete parameters.$schema;
  return { type: "function", function: { name, description, parameters } };
}

export const WRITE_TOOLS: ChatCompletionFunctionTool[] = [
  tool(
    "add_element",
    "Add one element (text, sticky, list, table, code, equation, shape or link) to a notebook page. Prefer several focused elements over one huge text block. Elements are placed in free space automatically; give x/y only when laying out a diagram.",
    addElementInput,
  ),
  tool("update_element", "Change an existing element's content or position. Only pass the fields to change.", updateElementInput),
  tool("delete_element", "Remove an element from the current page. Only when the user asks to remove or replace something.", deleteElementInput),
  tool("create_page", "Insert a new blank page after the current one and return its page_id, for content that does not fit or belongs on its own page.", createPageInput),
  tool(
    "draw_diagram",
    "Draw a colorful hand-drawn diagram or illustration (sketched shapes with soft color fills, doodle icons, arrows and handwritten labels) on a page, with a highlighted title, explanation and key points kept together. It streams onto the page live as you write it. The notebook lays it out, fits it on one page (never cut in half) and moves to a new page when space runs out. Use it only when the user asks for a diagram, flowchart, mind map, cycle, timeline, concept map or another drawing.",
    drawDiagramInput,
  ),
  tool(
    "draw_illustration",
    "Draw a labeled hand-drawn picture of a real thing — an organ, cell, plant, animal, machine, device, landform, building, molecule, apparatus — like a textbook figure sketched in a notebook: you write the picture as SVG paths, the notebook adds the pen wobble, color tints, handwritten part labels in columns either side, leader lines and dots on each part, plus title, explanation and key facts. Use it whenever the user asks for a diagram of the parts, anatomy, structure or appearance of a physical thing.",
    drawIllustrationInput,
  ),
  tool(
    "draw_sketchnote",
    "Create a whole colorful hand-drawn, hand-written study page (a sketchnote / visual notes poster): a decorated title, then numbered colored panels, each with its own mini drawing (mind map, note cards, cycle, flow), hand-ruled table, explanation, bullets, a sticky-note tip and a caption, closed by a takeaway banner. It streams onto the page live and flows onto new pages between rows. Use it only when the user asks for illustrated, visual or hand-drawn notes or a sketchnote; plain notes and summaries are written as text elements.",
    drawSketchnoteInput,
  ),
];

/** Chat mode can still draw a diagram on the page when the user asks for one. */
export const DRAWING_TOOLS = new Set(["draw_diagram", "draw_sketchnote", "draw_illustration"]);
export const CHAT_TOOLS: ChatCompletionFunctionTool[] = WRITE_TOOLS.filter((t) => DRAWING_TOOLS.has(t.function.name));

export const TOOL_LABELS: Record<string, string> = {
  add_element: "Adding to the page",
  update_element: "Updating an element",
  delete_element: "Removing an element",
  create_page: "Creating a page",
  draw_diagram: "Sketching a diagram",
  draw_sketchnote: "Drawing illustrated notes",
  draw_illustration: "Sketching an illustration",
};

/* -------------------------------------------------------------------------- */
/* Execution                                                                  */
/* -------------------------------------------------------------------------- */

type Content = z.infer<typeof addElementInput>;
type Known = { type: ElementType; data: unknown; pageId: string };

const pick = <T extends readonly string[]>(list: T, v: unknown, fallback: T[number]): T[number] =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T[number]) : fallback;

const place = (c: Partial<Content>): Placement => {
  const p: Placement = {};
  for (const k of ["x", "y", "w", "h"] as const) if (typeof c[k] === "number" && Number.isFinite(c[k])) p[k] = Math.round(c[k]!);
  return p;
};

const listItems = (items: Content["items"]) =>
  (items ?? []).map((it) =>
    typeof it === "string"
      ? { id: crypto.randomUUID(), text: it }
      : { id: crypto.randomUUID(), text: it.text, ...(it.checked !== undefined ? { checked: it.checked } : {}) },
  );

/** Full data for a new element of `type`, with defaults for anything left out. */
function buildData(type: AuthorableType, c: Partial<Content>): unknown {
  switch (type) {
    case "text":
      return {
        text: c.text ?? "",
        color: pick(INK_COLORS, c.color, "ink"),
        size: c.size ?? "md",
        ...(c.font ? { font: c.font } : {}),
        ...(c.highlight ? { mark: c.highlight } : {}),
      };
    case "sticky":
      return { text: c.text ?? "", color: pick(STICKY_COLORS, c.color, "yellow"), ...(c.font ? { font: c.font } : {}) };
    case "shape":
      return { kind: c.kind ?? "rect", color: pick(INK_COLORS, c.color, "ink"), stroke: 2, fill: c.fill ?? false };
    case "table":
      return { rows: c.rows ?? [["", ""], ["", ""]] };
    case "link":
      return { url: c.url ?? "" };
    case "code":
      return { code: c.code ?? "", language: codeLanguage(c.language ?? "typescript") };
    case "equation":
      return { latex: c.latex ?? "" };
    case "list":
      return {
        style: c.style ?? (c.items?.some((it) => typeof it !== "string" && it.checked !== undefined) ? "check" : "bullet"),
        items: listItems(c.items),
        ...(c.font ? { font: c.font } : {}),
        ...(c.list_color ? { color: c.list_color } : {}),
      };
  }
}

/** Only the fields the call set, shaped as element data for `type`. */
function patchData(type: AuthorableType, c: Partial<Content>): Record<string, unknown> {
  const p: Record<string, unknown> = {};
  if (c.text !== undefined && (type === "text" || type === "sticky")) p.text = c.text;
  if (c.color !== undefined) {
    if (type === "sticky") p.color = pick(STICKY_COLORS, c.color, "yellow");
    else if (type === "text" || type === "shape") p.color = pick(INK_COLORS, c.color, "ink");
  }
  if (c.size !== undefined && type === "text") p.size = c.size;
  if (c.font !== undefined && (type === "text" || type === "list" || type === "sticky")) p.font = c.font;
  if (c.highlight !== undefined && type === "text") p.mark = c.highlight;
  if (c.list_color !== undefined && type === "list") p.color = c.list_color;
  if (type === "list") {
    if (c.style !== undefined) p.style = c.style;
    if (c.items !== undefined) p.items = listItems(c.items);
  }
  if (c.rows !== undefined && type === "table") p.rows = c.rows;
  if (type === "code") {
    if (c.code !== undefined) p.code = c.code;
    if (c.language !== undefined) p.language = codeLanguage(c.language);
  }
  if (c.latex !== undefined && type === "equation") p.latex = c.latex;
  if (type === "shape") {
    if (c.kind !== undefined) p.kind = c.kind;
    if (c.fill !== undefined) p.fill = c.fill;
  }
  if (c.url !== undefined && type === "link") p.url = c.url;
  return p;
}

const problem = (err: z.ZodError) => err.issues.map((i) => `${i.path.join(".") || "data"}: ${i.message}`).join("; ");

/**
 * Applies tool calls to a working copy of the page so later calls in the
 * same run can refer to what earlier ones created.
 */
export class AgentWorkspace {
  readonly ops: AgentOp[] = [];
  private known = new Map<string, Known>();
  private pages = new Set<string>();

  constructor(
    private currentPageId: string,
    elements: ContextElement[],
    pageIds: string[],
  ) {
    for (const el of elements) this.known.set(el.id, { type: el.type as ElementType, data: el.data, pageId: currentPageId });
    for (const id of pageIds) this.pages.add(id);
  }

  /** Runs one tool call and returns the JSON result for the model. */
  run(name: string, rawArgs: string, opts: { id?: string } = {}): { ok: true; result: object; op: AgentOp } | { ok: false; error: string } {
    let args: unknown;
    try {
      args = rawArgs.trim() ? JSON.parse(rawArgs) : {};
    } catch {
      return { ok: false, error: "Arguments were not valid JSON." };
    }

    switch (name) {
      case "add_element": {
        const parsed = addElementInput.safeParse(args);
        if (!parsed.success) return { ok: false, error: problem(parsed.error) };
        const c = parsed.data;
        const pageId = c.page_id && this.pages.has(c.page_id) ? c.page_id : this.currentPageId;
        const data = elementDataSchemas[c.type].safeParse(buildData(c.type, c));
        if (!data.success) return { ok: false, error: problem(data.error) };
        const id = crypto.randomUUID();
        const element = { type: c.type, data: data.data } as AuthoredElement;
        this.known.set(id, { type: c.type, data: data.data, pageId });
        const where = { ...place(c), ...(c.zone ? { zone: c.zone } : {}), ...(c.slot ? { slot: c.slot } : {}) };
        return this.emit({ op: "add", id, pageId, element, place: where }, { id, page_id: pageId });
      }
      case "update_element": {
        const parsed = updateElementInput.safeParse(args);
        if (!parsed.success) return { ok: false, error: problem(parsed.error) };
        const c = parsed.data;
        const el = this.known.get(c.id);
        if (!el) return { ok: false, error: `No element with id ${c.id} on this page.` };
        const geometry = place(c);
        let data: Record<string, unknown> | undefined;
        if (isAuthorable(el.type)) {
          const patch = patchData(el.type, c);
          if (Object.keys(patch).length) {
            const merged = elementDataSchemas[el.type].safeParse({ ...(el.data as object), ...patch });
            if (!merged.success) return { ok: false, error: problem(merged.error) };
            data = patch;
            el.data = merged.data;
          }
        }
        if (!data && !Object.keys(geometry).length) return { ok: false, error: "Nothing to change for this element type." };
        return this.emit({ op: "update", id: c.id, data, place: geometry }, { id: c.id, updated: true });
      }
      case "delete_element": {
        const parsed = deleteElementInput.safeParse(args);
        if (!parsed.success) return { ok: false, error: problem(parsed.error) };
        if (!this.known.delete(parsed.data.id)) return { ok: false, error: `No element with id ${parsed.data.id} on this page.` };
        return this.emit({ op: "delete", id: parsed.data.id }, { id: parsed.data.id, deleted: true });
      }
      case "create_page": {
        const parsed = createPageInput.safeParse(args);
        if (!parsed.success) return { ok: false, error: problem(parsed.error) };
        if (this.ops.filter((o) => o.op === "create_page").length >= 10) return { ok: false, error: "Too many new pages in one run." };
        const pageId = crypto.randomUUID();
        this.pages.add(pageId);
        return this.emit({ op: "create_page", pageId, template: parsed.data.template }, { page_id: pageId });
      }
      case "draw_diagram": {
        // Forgiving on purpose: near-miss colors, shapes or lengths are corrected instead of losing the drawing.
        const diagram = coerceDiagram(args);
        if (!diagram) return { ok: false, error: "The diagram needs a nodes array with at least one node that has an id and a label." };
        const pageId = this.pageFor(args);
        const id = opts.id ?? crypto.randomUUID();
        return this.emit(
          { op: "diagram", id, pageId, diagram },
          {
            diagram_id: id,
            page_id: pageId,
            nodes: diagram.nodes.length,
            edges: diagram.edges.length,
            placement: "automatic: kept whole in empty space on the page, or on a new page if it does not fit",
          },
        );
      }
      case "draw_illustration": {
        const illustration = coerceIllustration(args);
        if (!illustration) return { ok: false, error: "The illustration needs a strokes array of SVG path data (field d) in a 400×400 box." };
        const pageId = this.pageFor(args);
        const id = opts.id ?? crypto.randomUUID();
        return this.emit(
          { op: "illustration", id, pageId, illustration },
          {
            illustration_id: id,
            page_id: pageId,
            strokes: illustration.strokes.length,
            labels: illustration.labels.length,
            placement: "automatic: kept whole in empty space on the page, or on a new page if it does not fit",
          },
        );
      }
      case "draw_sketchnote": {
        const sketchnote = coerceSketchnote(args);
        if (!sketchnote || !sketchnote.sections.length) return { ok: false, error: "The sketchnote needs a sections array with at least one section that has a heading." };
        const pageId = this.pageFor(args);
        const id = opts.id ?? crypto.randomUUID();
        return this.emit(
          { op: "sketchnote", id, pageId, sketchnote },
          {
            sketchnote_id: id,
            page_id: pageId,
            sections: sketchnote.sections.length,
            placement: "automatic: below the page's content, continuing onto new pages between rows of panels",
          },
        );
      }
      default:
        return { ok: false, error: `Unknown tool ${name}.` };
    }
  }

  /**
   * The diagram as far as the model has written it, while its arguments are
   * still streaming, so the page can draw it live. Not recorded as an op.
   */
  preview(name: string, rawArgs: string, id: string): Extract<AgentOp, { op: "diagram" | "sketchnote" | "illustration" }> | null {
    const args = parsePartialJson(rawArgs);
    if (name === "draw_illustration") {
      const illustration = coerceIllustration(args);
      return illustration ? { op: "illustration", id, pageId: this.pageFor(args), illustration, partial: true } : null;
    }
    if (name === "draw_sketchnote") {
      const sketchnote = coerceSketchnote(args);
      return sketchnote ? { op: "sketchnote", id, pageId: this.pageFor(args), sketchnote, partial: true } : null;
    }
    const diagram: DiagramSpec | null = coerceDiagram(args);
    if (!diagram) return null;
    return { op: "diagram", id, pageId: this.pageFor(args), diagram, partial: true };
  }

  private pageFor(args: unknown) {
    const pageId = args && typeof args === "object" ? (args as { page_id?: unknown }).page_id : undefined;
    return typeof pageId === "string" && this.pages.has(pageId) ? pageId : this.currentPageId;
  }

  private emit(op: AgentOp, result: object) {
    this.ops.push(op);
    return { ok: true as const, result, op };
  }
}
