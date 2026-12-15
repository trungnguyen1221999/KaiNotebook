import { applyAgentOps } from "@/components/workspace/agent/apply-ops";
import { PLACE_GAP, estimateHeight, occupiedRects, type Rect } from "@/components/workspace/element-factory";
import { PAGE_HEIGHT } from "@/components/workspace/page-surface";
import { TEMPLATE_GUIDES } from "@/lib/notebooks/template-guides";
import { baseTemplate, type PageTemplate } from "@/lib/notebooks/templates";
import { bounds, type NotebookDoc, type PageElement } from "@/lib/notebooks/elements";

/**
 * Writes dictated text onto the notebook. Each paragraph is one text element;
 * phrases are appended to it while it still fits where it is, and a new
 * paragraph is placed below it (or in the template's next lines, or on a new
 * page) when the speaker pauses or the space runs out.
 */

/** Paragraphs longer than this start a new element even without a pause. */
const MAX_PARAGRAPH = 900;
const BOTTOM_MARGIN = 24;

export type VoiceWrite = {
  doc: NotebookDoc;
  /** The paragraph that later phrases continue. */
  cursorId: string | null;
  /** Elements created by this write (a new paragraph, possibly split across pages). */
  added: PageElement[];
  /** True when this write started a new paragraph (its own undo step). */
  created: boolean;
};

type WriteInput = {
  text: string;
  newParagraph: boolean;
  /** The paragraph being continued, if any. */
  cursorId: string | null;
  /** Where new paragraphs go when there is no cursor on this page. */
  pageId: string;
  /** An id for a new paragraph, made by the caller so a re-run gives the same result. */
  newId: string;
  template: PageTemplate;
  measure?: (el: PageElement) => Rect | null;
  /** Element being typed into; voice never appends to it. */
  editingId: string | null;
};

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w + PLACE_GAP && b.x < a.x + a.w + PLACE_GAP && a.y < b.y + b.h + PLACE_GAP && b.y < a.y + a.h + PLACE_GAP;

function joinText(previous: string, next: string) {
  if (!previous) return next;
  if (/\s$/.test(previous)) return previous + next;
  // Fish Audio returns sentences with punctuation; join phrases with a space unless the next starts with punctuation.
  return /^[,.;:!?)]/.test(next) ? previous + next : `${previous} ${next}`;
}

const capitalise = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

export function writeVoiceText(doc: NotebookDoc, input: WriteInput): VoiceWrite {
  const text = input.text.trim();
  if (!text) return { doc, cursorId: input.cursorId, added: [], created: false };

  const cursor = input.cursorId ? doc.elements.find((el) => el.id === input.cursorId) : undefined;
  const continuing =
    cursor?.type === "text" &&
    !input.newParagraph &&
    cursor.id !== input.editingId &&
    cursor.data.text.length + text.length <= MAX_PARAGRAPH;

  if (continuing && cursor.type === "text") {
    const joined = joinText(cursor.data.text, text);
    const grown = { ...cursor, data: { ...cursor.data, text: joined } };
    const w = Math.abs(cursor.w);
    const box = bounds(cursor);
    const rendered = input.measure?.(cursor);
    // Grow from the rendered height by the estimated extra lines.
    const extra = Math.max(0, estimateHeight(grown, w) - estimateHeight(cursor, w));
    const next: Rect = { x: box.x, y: box.y, w, h: Math.max(rendered?.h ?? box.h, box.h) + extra };
    const taken = occupiedRects(doc, cursor.pageId, input.measure, new Set([cursor.id]));
    const fits = next.y + next.h <= PAGE_HEIGHT - BOTTOM_MARGIN && !taken.some((r) => overlaps(next, r));
    if (fits) {
      return {
        doc: { ...doc, elements: doc.elements.map((el) => (el.id === cursor.id ? (grown as PageElement) : el)) },
        cursorId: cursor.id,
        added: [],
        created: false,
      };
    }
  }

  // A new paragraph: under the previous one on plain paper, or in the template's next free lines.
  const template = baseTemplate(doc.pages.find((p) => p.id === input.pageId)?.template ?? input.template);
  const zoned = TEMPLATE_GUIDES[template].zones.length > 0;
  const prev = cursor && cursor.pageId === input.pageId ? (input.measure?.(cursor) ?? bounds(cursor)) : null;
  const place = !zoned && prev ? { x: Math.round(prev.x), y: Math.round(prev.y + prev.h + PLACE_GAP) } : {};
  // Without a newline the new paragraph just continues the sentence flow, so start it with a capital.
  const body = capitalise(text);

  const result = applyAgentOps(
    doc,
    [{ op: "add", id: input.newId, pageId: input.pageId, element: { type: "text", data: { text: body, color: "ink", size: "md" } }, place }],
    { currentPageId: input.pageId, template: input.template, measure: input.measure },
  );
  const byId = new Map(result.doc.elements.map((el) => [el.id, el]));
  const added = result.addedIds.map((id) => byId.get(id)!).filter(Boolean);
  return { doc: result.doc, cursorId: added.at(-1)?.id ?? input.cursorId, added, created: added.length > 0 };
}
