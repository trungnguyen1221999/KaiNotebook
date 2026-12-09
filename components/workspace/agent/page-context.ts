import { freeBands, occupiedRects, type Rect } from "@/components/workspace/element-factory";
import type { ContextElement, PageContext } from "@/lib/agent/protocol";
import { bounds, isAuthorable, type NotebookDoc, type PageElement } from "@/lib/notebooks/elements";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** One readable line for an element, used in summaries. */
export function describeElement(el: PageElement, limit = 280): string {
  switch (el.type) {
    case "text":
      return `Text${el.data.size === "lg" ? " (title)" : ""}: "${clip(oneLine(el.data.text), limit)}"`;
    case "sticky":
      return `Sticky note: "${clip(oneLine(el.data.text), limit)}"`;
    case "list":
      return `${el.data.style === "check" ? "Checklist" : el.data.style === "number" ? "Numbered list" : "List"}: ${clip(
        el.data.items.map((it) => `${el.data.style === "check" ? (it.checked ? "[x] " : "[ ] ") : ""}${oneLine(it.text)}`).join("; "),
        limit,
      )}`;
    case "table":
      return `Table ${el.data.rows.length}×${el.data.rows[0]?.length ?? 0}: ${clip(el.data.rows.slice(0, 4).map((r) => r.join(" | ")).join(" / "), limit)}`;
    case "code":
      return `Code (${el.data.language}, ${el.data.code.split("\n").length} lines): ${clip(oneLine(el.data.code), limit)}`;
    case "equation":
      return `Equation: ${clip(el.data.latex, limit)}`;
    case "link":
      return `Link: ${el.data.preview?.title ? `${el.data.preview.title} — ` : ""}${el.data.url}`;
    case "image":
      return `Image: ${el.data.name}`;
    case "file":
      return `File: ${el.data.name}`;
    case "shape":
      return `Shape: ${el.data.kind}`;
    case "ink":
      return "Ink stroke";
  }
}

/** Reading order: top to bottom, then left to right. */
export const readingOrder = (a: PageElement, b: PageElement) => {
  const ba = bounds(a);
  const bb = bounds(b);
  return Math.abs(ba.y - bb.y) > 24 ? ba.y - bb.y : ba.x - bb.x;
};

/** A short digest of a page: content in reading order, with ink and shapes counted rather than listed. */
export function summarizePage(elements: PageElement[], limit = 280): string {
  const sorted = [...elements].sort(readingOrder);
  const lines: string[] = [];
  let ink = 0;
  let shapes = 0;
  for (const el of sorted) {
    if (el.type === "ink") ink++;
    else if (el.type === "shape") shapes++;
    else lines.push(`- ${describeElement(el, limit)}`);
  }
  if (shapes) lines.push(`- ${shapes} shape${shapes === 1 ? "" : "s"} (boxes, lines or arrows)`);
  if (ink) lines.push(`- ${ink} handwritten ink stroke${ink === 1 ? "" : "s"} (drawing or handwriting; not readable as text)`);
  return lines.join("\n");
}

export function contextElement(el: PageElement, measure: (el: PageElement) => Rect | null): ContextElement {
  const b = measure(el) ?? bounds(el);
  const box = { id: el.id, type: el.type, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) };
  if (isAuthorable(el.type)) {
    if (el.type === "code") return { ...box, data: { ...el.data, code: clip(el.data.code, 6_000) } };
    if (el.type === "link") return { ...box, data: { url: el.data.url, title: el.data.preview?.title } };
    return { ...box, data: el.data };
  }
  if (el.type === "image" || el.type === "file") return { ...box, data: { name: el.data.name } };
  return box;
}

/** Everything the agent needs to know about the page, read fresh before each message. */
export function buildPageContext(
  doc: NotebookDoc,
  pageId: string,
  notebookTitle: string,
  measure: (el: PageElement) => Rect | null,
): PageContext {
  const index = Math.max(0, doc.pages.findIndex((p) => p.id === pageId));
  const page = doc.pages[index];
  const onPage = doc.elements.filter((el) => el.pageId === pageId);
  // Ink can be thousands of strokes; the agent only needs where they are.
  const detailed = onPage.filter((el) => el.type !== "ink").slice(0, 400);
  const inkBoxes = onPage.filter((el) => el.type === "ink").slice(0, 150);

  return {
    notebookTitle,
    pageId,
    pageNumber: index + 1,
    pageCount: doc.pages.length,
    template: page?.template ?? "blank",
    summary: clip(summarizePage(onPage), 30_000),
    freeAreas: freeBands(occupiedRects(doc, pageId, measure)),
    elements: [...detailed, ...inkBoxes].map((el) => contextElement(el, measure)),
    otherPages: doc.pages
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.id !== pageId)
      .map(({ p, i }) => {
        const els = doc.elements.filter((el) => el.pageId === p.id);
        return { id: p.id, number: i + 1, summary: clip(oneLine(summarizePage(els, 80)) || "empty", 400) };
      }),
  };
}

export type Suggestion = { label: string; prompt: string; mode: "chat" | "write" };

/** 3–4 starting points that fit what is on the page (and any attached document). */
export function suggestionsFor(elements: PageElement[], hasDocument: boolean): Suggestion[] {
  const has = (t: PageElement["type"]) => elements.some((el) => el.type === t);
  const words = elements.reduce((n, el) => {
    if (el.type === "text" || el.type === "sticky") return n + el.data.text.split(/\s+/).length;
    if (el.type === "list") return n + el.data.items.reduce((m, it) => m + it.text.split(/\s+/).length, 0);
    return n;
  }, 0);
  const out: Suggestion[] = [];

  if (hasDocument) {
    out.push({ label: "Summarize document", prompt: "Summarize the attached document: key ideas, then the main points of each section.", mode: "chat" });
    out.push({ label: "Visual notes", prompt: "Make colorful hand-drawn visual notes (a sketchnote) from the attached document, with a drawing in every section.", mode: "write" });
    out.push({ label: "Notes from document", prompt: "Make structured study notes from the attached document on this page.", mode: "write" });
  }
  if (has("code")) out.push({ label: "Explain code", prompt: "Explain the code on this page step by step, and point out any bugs or improvements.", mode: "chat" });
  if (has("equation")) out.push({ label: "Explain equations", prompt: "Explain each equation on this page in plain language, with what every symbol means.", mode: "chat" });
  if (has("table")) out.push({ label: "Analyze table", prompt: "Analyze the table on this page: patterns, outliers and a short conclusion.", mode: "chat" });
  if (words > 40) {
    out.push({ label: "Visual notes", prompt: "Turn this page into colorful hand-drawn visual notes (a sketchnote), with a drawing in every section.", mode: "write" });
    out.push({ label: "Summarize", prompt: "Summarize this page in a few bullet points.", mode: "chat" });
    out.push({ label: "Make notes", prompt: "Turn the content on this page into clean, structured notes with headings and key points.", mode: "write" });
    out.push({ label: "Quiz me", prompt: "Write 5 quiz questions about this page, with answers at the end.", mode: "chat" });
  }
  if (has("list") && elements.some((el) => el.type === "list" && el.data.style === "check")) {
    out.push({ label: "Plan next steps", prompt: "Look at the checklist on this page and suggest a prioritized plan for what's left.", mode: "chat" });
  }
  if (words > 0 || has("list")) out.push({ label: "Draw diagram", prompt: "Draw a colorful hand-drawn diagram on this page showing how the ideas here connect.", mode: "write" });
  if (!elements.length) {
    out.push(
      { label: "Brainstorm ideas", prompt: "Help me brainstorm ideas. Ask me what the topic is first if it isn't clear.", mode: "chat" },
      { label: "Make study notes", prompt: "Create a study notes page template with sections for key terms, summary and questions.", mode: "write" },
      { label: "Plan my week", prompt: "Create a weekly planner on this page with a checklist for each day.", mode: "write" },
      { label: "Draw diagram", prompt: "Draw a simple flowchart on this page for a process I describe. Ask me for the process first.", mode: "chat" },
    );
  }
  if (elements.length) {
    out.push(
      { label: "Summarize", prompt: "Summarize this page in a few bullet points.", mode: "chat" },
      { label: "Expand on this", prompt: "Expand on what's on this page with more detail and examples, as notes I can add.", mode: "chat" },
      { label: "Make notes", prompt: "Turn the content on this page into clean, structured notes with headings and key points.", mode: "write" },
    );
  }
  const seen = new Set<string>();
  return out.filter((s) => (seen.has(s.label) ? false : (seen.add(s.label), true))).slice(0, 4);
}
