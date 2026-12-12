import {
  AUTO_HEIGHT,
  DEFAULT_SIZE,
  authoredWidth,
  estimateHeight,
  makeElement,
  newId,
  placeDrafts,
  type AuthoredPiece,
  type PlacementItem,
  type Rect,
} from "@/components/workspace/element-factory";
import { buildDiagram, coerceDiagram } from "@/lib/notebooks/diagram";
import { buildIllustration, coerceIllustration } from "@/lib/notebooks/illustration";
import { buildSketchnote, coerceSketchnote } from "@/lib/notebooks/sketchnote";
import type { AgentOp, AuthoredElement } from "@/lib/agent/protocol";
import { TEMPLATE_KEYS, type PageTemplate } from "@/lib/notebooks/templates";
import type { NotebookDoc, NotebookPage, PageElement } from "@/lib/notebooks/elements";

/** Agent-made changes waiting for Keep or Discard. */
export type PendingRun = {
  tag: string;
  addedIds: ReadonlySet<string>;
  /** Added elements that flow freely; diagram parts are left out so their layout stays intact. */
  settleIds: ReadonlySet<string>;
  pageIds: string[];
  count: number;
  /** The reply that made the change, when it came from write mode. */
  messageId: string | null;
};

export type AppliedRun = {
  doc: NotebookDoc;
  /** Elements this run created (for the preview outline and Discard). */
  addedIds: string[];
  /** Added elements outside diagram blocks. */
  settleIds: string[];
  /** Pages this run created. */
  pageIds: string[];
  changed: number;
};

/**
 * An op from the backend, ready to apply. Drawings arrive as the model wrote them, so they are corrected here (near-miss
 * colors, shapes and lengths are fixed rather than losing the drawing); one that can't be used at all is dropped.
 */
export function normalizeOp(op: AgentOp): AgentOp | null {
  switch (op.op) {
    case "diagram": {
      const diagram = coerceDiagram(op.diagram);
      return diagram ? { ...op, diagram } : null;
    }
    case "illustration": {
      const illustration = coerceIllustration(op.illustration);
      return illustration ? { ...op, illustration } : null;
    }
    case "sketchnote": {
      const sketchnote = coerceSketchnote(op.sketchnote);
      return sketchnote?.sections.length ? { ...op, sketchnote } : null;
    }
    default:
      return op;
  }
}

/** Markdown blocks or selections become "add" ops; pieces keep their template section. */
export function authoredToOps(els: (AuthoredElement | AuthoredPiece)[], pageId: string): AgentOp[] {
  return els.map((item) => {
    const piece = "element" in item ? item : { element: item, place: {} };
    return { op: "add" as const, id: newId(), pageId, element: piece.element, place: piece.place };
  });
}

function insertPage(doc: NotebookDoc, page: NotebookPage, afterId: string): NotebookDoc {
  const at = doc.pages.findIndex((p) => p.id === afterId);
  const pages = at === -1 ? [...doc.pages, page] : [...doc.pages.slice(0, at + 1), page, ...doc.pages.slice(at + 1)];
  return { ...doc, pages };
}

type PlaceOp = Extract<AgentOp, { op: "add" | "diagram" | "sketchnote" | "illustration" }>;

function itemsFor(op: PlaceOp): PlacementItem[] {
  if (op.op === "diagram") {
    // The drawing stays whole; notes too long to share its page follow it and may continue on the next page.
    const built = buildDiagram(op.diagram, op.id, { partial: op.partial });
    return [{ block: op.id, variants: built.variants }, ...built.trailing.map((el) => ({ el: { ...el, pageId: op.pageId }, anchored: false }))];
  }
  if (op.op === "illustration") {
    const built = buildIllustration(op.illustration, op.id);
    return [{ block: op.id, variants: built.variants }, ...built.trailing.map((el) => ({ el: { ...el, pageId: op.pageId }, anchored: false }))];
  }
  if (op.op === "sketchnote") {
    // Each row of panels stays whole; the page breaks between rows.
    return buildSketchnote(op.sketchnote, op.id, { partial: op.partial }).map((els, i) => ({ block: `${op.id}:${i}`, variants: [els] }));
  }
  return [itemFor(op)];
}

function itemFor(op: Extract<AgentOp, { op: "add" }>): PlacementItem {
  const { element, place } = op;
  const isLine = element.type === "shape" && (element.data.kind === "line" || element.data.kind === "arrow");
  const w = place.w ?? (element.type === "shape" ? DEFAULT_SIZE.shape.w : authoredWidth(element));
  const estimated = estimateHeight(element, Math.abs(w));
  const h = isLine ? (place.h ?? 0) : AUTO_HEIGHT.has(element.type) ? estimated : (place.h ?? estimated);
  const el = makeElement(element.type, op.pageId, { x: place.x ?? 0, y: place.y ?? 0 }, element.data as never, 0, {
    w: isLine ? w : Math.max(24, w),
    h,
  }) as PageElement;
  return { el: { ...el, id: op.id }, anchored: place.x !== undefined && place.y !== undefined, zone: place.zone, slot: place.slot };
}

/**
 * Applies an agent run to the doc as one pure change: new pages, deletions,
 * updates, then new elements placed in free space so nothing covers existing content.
 */
export function applyAgentOps(
  doc: NotebookDoc,
  ops: AgentOp[],
  opts: { currentPageId: string; template: PageTemplate; measure?: (el: PageElement) => Rect | null },
): AppliedRun {
  let next = doc;
  const pageIds: string[] = [];
  let lastNewPage = opts.currentPageId;

  for (const op of ops) {
    if (op.op !== "create_page" || next.pages.some((p) => p.id === op.pageId)) continue;
    const template = (TEMPLATE_KEYS as readonly string[]).includes(op.template ?? "") ? (op.template as PageTemplate) : opts.template;
    next = insertPage(next, { id: op.pageId, template }, lastNewPage);
    lastNewPage = op.pageId;
    pageIds.push(op.pageId);
  }

  const deleted = new Set(ops.flatMap((op) => (op.op === "delete" ? [op.id] : [])));
  if (deleted.size) next = { ...next, elements: next.elements.filter((el) => !deleted.has(el.id)) };

  const updates = new Map<string, Extract<AgentOp, { op: "update" }>[]>();
  for (const op of ops) if (op.op === "update") updates.set(op.id, [...(updates.get(op.id) ?? []), op]);
  let updated = 0;
  if (updates.size) {
    next = {
      ...next,
      elements: next.elements.map((el) => {
        const list = updates.get(el.id);
        if (!list) return el;
        updated++;
        return list.reduce<PageElement>(
          (acc, u) =>
            ({
              ...acc,
              ...u.place,
              data: u.data ? { ...acc.data, ...u.data } : acc.data,
            }) as PageElement,
          el,
        );
      }),
    };
  }

  // Adds and diagrams, grouped by page, in the order the agent made them.
  const addsByPage = new Map<string, PlaceOp[]>();
  for (const op of ops) {
    if (op.op !== "add" && op.op !== "diagram" && op.op !== "sketchnote" && op.op !== "illustration") continue;
    const pageId = next.pages.some((p) => p.id === op.pageId) ? op.pageId : opts.currentPageId;
    addsByPage.set(pageId, [...(addsByPage.get(pageId) ?? []), { ...op, pageId }]);
  }

  const addedIds: string[] = [];
  const settleIds: string[] = [];
  for (const [pageId, adds] of addsByPage) {
    const placed = placeDrafts(next, pageId, adds.flatMap(itemsFor), opts.measure);
    for (const el of placed.elements) if (!placed.blockIds.has(el.id)) settleIds.push(el.id);
    for (const p of placed.newPages) {
      const template = next.pages.find((pg) => pg.id === pageId)?.template ?? opts.template;
      next = insertPage(next, { id: p.id, template }, p.afterPageId);
      pageIds.push(p.id);
    }
    next = { ...next, elements: [...next.elements, ...placed.elements] };
    addedIds.push(...placed.elements.map((el) => el.id));
  }

  return { doc: next, addedIds, settleIds, pageIds, changed: addedIds.length + updated + deleted.size + pageIds.length };
}
