import { z } from "zod";

import type { DiagramSpec } from "@/lib/notebooks/diagram";
import type { IllustrationSpec } from "@/lib/notebooks/illustration";
import type { SketchnoteSpec } from "@/lib/notebooks/sketchnote";
import type { AuthorableType, ElementData } from "@/lib/notebooks/elements";
import type { AgentUI } from "@/lib/scheduler/types";

/**
 * The wire format between the agent panel and `/api/agent`.
 * Requests are JSON; responses are newline-delimited JSON events.
 */

/**
 * Model tiers the panel offers. The server maps each tier to the configured
 * provider's model (see `lib/agent/provider.ts`); labels follow `AI_PROVIDER`.
 */
const GEMINI = process.env.NEXT_PUBLIC_AI_PROVIDER !== "cloudhike";
export const AGENT_MODELS = [
  { id: "fast", label: GEMINI ? "Gemini Flash" : "Haiku 5.5", hint: "Fast" },
  { id: "smart", label: GEMINI ? "Gemini Pro" : "Sonnet 5.5", hint: "Smarter" },
] as const;
export type AgentModel = (typeof AGENT_MODELS)[number]["id"];
export const DEFAULT_MODEL: AgentModel = "fast";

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

const selectionSchema = z.object({
  text: z.string().max(SELECTION_TEXT_LIMIT + 100),
  images: z
    .array(z.string().max(2_500_000).regex(/^data:image\/(jpeg|png|webp);base64,/))
    .max(SELECTION_IMAGE_LIMIT)
    .default([]),
});

export const explainRequestSchema = z.object({
  selection: selectionSchema,
  /** Text of selected files, already cut to a readable length. */
  documents: z.array(z.object({ name: z.string().max(255), text: z.string().max(EXPLAIN_DOCUMENT_CHARS) })).max(3).default([]),
});
export type ExplainRequest = z.input<typeof explainRequestSchema>;

const contextElementSchema = z.object({
  id: z.string().max(64),
  type: z.string().max(16),
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  data: z.unknown().optional(),
});

export const agentRequestSchema = z.object({
  mode: z.enum(["chat", "write"]),
  model: z.enum(AGENT_MODELS.map((m) => m.id) as [AgentModel, ...AgentModel[]]).default(DEFAULT_MODEL),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(60_000), selection: selectionSchema.optional() }))
    .min(1)
    .max(60),
  context: z.object({
    notebookTitle: z.string().max(200),
    pageId: z.string().max(64),
    pageNumber: z.number().int(),
    pageCount: z.number().int(),
    template: z.string().max(32),
    summary: z.string().max(40_000),
    freeAreas: z.array(z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })).max(12),
    elements: z.array(contextElementSchema).max(600),
    otherPages: z.array(z.object({ id: z.string().max(64), number: z.number().int(), summary: z.string().max(600) })).max(500),
  }),
  documents: z
    .array(z.object({ id: z.string().max(64), name: z.string().max(255), pages: z.number().int(), text: z.string().max(DOCUMENT_TEXT_LIMIT), truncated: z.boolean() }))
    .max(3)
    .default([]),
  /** A cloud browser still open from an earlier turn of this chat (e.g. after the user signed in). */
  browserSessionId: z.string().max(128).optional(),
});
export type AgentRequest = z.input<typeof agentRequestSchema>;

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
  /** A hand-drawn diagram block, laid out and sketched on the client. `id` seeds its element ids. */
  | { op: "diagram"; id: string; pageId: string; diagram: DiagramSpec; partial?: boolean }
  /** A whole illustrated note page (sections of drawings and notes), placed row by row. */
  | { op: "sketchnote"; id: string; pageId: string; sketchnote: SketchnoteSpec; partial?: boolean }
  /** A labeled picture of the thing itself (a heart, a cell, a volcano) sketched from paths. */
  | { op: "illustration"; id: string; pageId: string; illustration: IllustrationSpec; partial?: boolean }
  | { op: "update"; id: string; data?: Record<string, unknown>; place: Placement }
  | { op: "delete"; id: string };

export type AgentEvent =
  | { t: "text"; v: string }
  | { t: "tool"; name: string; label: string }
  /** A new change, or a newer version of one already sent with the same id (a diagram growing as it streams). */
  | { t: "op"; op: AgentOp }
  /** Withdraws a streamed change whose final version failed. */
  | { t: "drop"; id: string }
  /** The cloud browser opened (or reconnected): `liveUrl` embeds its live view. */
  | { t: "browser"; sessionId: string; liveUrl: string }
  /** The browser is on a new page. */
  | { t: "browser_page"; url: string; title: string }
  /** What the agent is doing in the browser right now. */
  | { t: "browser_action"; label: string }
  /** The agent needs the user to take control (sign in, solve a check) before it can continue. */
  | { t: "browser_takeover"; reason: string; kind: TakeoverKind }
  | { t: "browser_closed" }
  /** The agent's plan for a browser task; `current` is the 1-based step it is working on. */
  | { t: "plan"; steps: string[]; current?: number }
  /** Generative UI in the chat (dashboard agent): a schedule form, a new notebook, a task card… */
  | { t: "ui"; ui: AgentUI }
  | { t: "error"; message: string }
  | { t: "done" };

export type TakeoverKind = "login" | "captcha" | "verification" | "other";
