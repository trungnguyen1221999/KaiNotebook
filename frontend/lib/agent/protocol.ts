import type { AuthorableType, ElementData, PageElement } from "@/lib/notebooks/elements";

/**
 * The wire format between the agent panel and the backend's `/api/ai/chat`.
 * Requests are JSON; responses are newline-delimited JSON events.
 */

export type AgentMode = "chat" | "write";

/** Documents the user attaches to the chat. */
export const DOCUMENT_LIMIT_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_ACCEPT = ".pdf,.docx,.txt,.md,.markdown,.csv,.json";
/**
 * Extracted text kept per document. Only small documents reach the model
 * whole; larger ones are searched and read a few pages at a time.
 */
export const DOCUMENT_TEXT_LIMIT = 400_000;

/** How much of each selected file a quick explanation reads. */
export const EXPLAIN_DOCUMENT_CHARS = 24_000;

export type AgentDocument = { id: string; name: string; pages: number; text: string; truncated: boolean };

/** An element as the agent sees it. Ink and uploads only report their type and box. */
export type ContextElement = { id: string; type: string; x: number; y: number; w: number; h: number; data?: unknown };

export type PageContext = {
  notebookTitle: string;
  pageId: string;
  pageNumber: number;
  pageCount: number;
  template: string;
  /** Short human-readable digest of the current page. */
  summary: string;
  /** Free rectangles the client found on the page, largest first. */
  freeAreas: { x: number; y: number; w: number; h: number }[];
  elements: ContextElement[];
  /** One line per other page. */
  otherPages: { id: string; number: number; summary: string }[];
};

/**
 * Page content the user picked with the AI cursor. `text` describes it (with
 * typed content verbatim); `images` are JPEG data URLs of what can't be read
 * as text: handwriting, drawings, diagrams, pictures and scanned PDF pages.
 */
export type SelectionContent = { text: string; images: string[] };

/** Images one message or explanation may carry. */
export const SELECTION_IMAGE_LIMIT = 4;
export const SELECTION_TEXT_LIMIT = 16_000;

/** What the AI cursor sends to be explained; the .NET backend checks it. */
export type ExplainRequest = {
  selection: SelectionContent;
  /** Text of selected files, already cut to a readable length. */
  documents: { name: string; text: string }[];
};

/**
 * Placement hints the agent may give; the client always resolves overlaps.
 * `zone` / `slot` name a printed section of the page template (and a row or
 * cell in it); see `TEMPLATE_GUIDES`.
 */
export type Placement = { x?: number; y?: number; w?: number; h?: number; zone?: string; slot?: string };

export type AuthoredElement = { [T in AuthorableType]: { type: T; data: ElementData[T] } }[AuthorableType];

/** One change the agent made in write mode. Applied on the client as a single undo step. */
export type AgentOp =
  | { op: "create_page"; pageId: string; template?: string }
  | { op: "add"; id: string; pageId: string; element: AuthoredElement; place: Placement }
  /**
   * A drawing the backend already built (pen strokes, labels, notes): a diagram or illustration (`variants` are
   * arrangements of the whole block, most compact first, plus `trailing` notes that flow after it) or a sketchnote
   * (`rows` of panels, each placed whole). The client only places and sketches it.
   */
  | { op: "drawing"; kind: "diagram" | "illustration" | "sketchnote"; id: string; pageId: string; variants?: PageElement[][]; trailing?: PageElement[]; rows?: PageElement[][] }
  | { op: "update"; id: string; data?: Record<string, unknown>; place: Placement }
  | { op: "delete"; id: string };

export type AgentEvent =
  | { t: "text"; v: string }
  | { t: "tool"; name: string; label: string }
  | { t: "op"; op: AgentOp }
  | { t: "error"; message: string }
  | { t: "done" };
