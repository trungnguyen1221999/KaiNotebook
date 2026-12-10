import "server-only";

import { z } from "zod";
import type { ChatCompletionFunctionTool } from "openai/resources/chat/completions";

import type { AgentDocument } from "@/lib/agent/protocol";

/**
 * Attached documents, made cheap to answer from. Small documents go into the
 * prompt whole. Large ones are split into pages and chunks: the prompt gets a
 * page map plus the excerpts that best match the question, and the model can
 * search or read more pages with tools instead of rereading the whole file on
 * every turn.
 */

/** Total characters of document text sent whole; above this the agent retrieves. (~10k tokens) */
export const INLINE_DOCUMENT_CHARS = 40_000;
/** Excerpts placed in the prompt for the current question. */
const PRELOADED_CHUNKS = 6;
const CHUNK_CHARS = 1_400;
const CHUNK_OVERLAP = 200;
/** Pseudo-page size for documents without page markers (Word, text). */
const SECTION_CHARS = 3_500;
/** Most text a single read_document_pages call returns. */
const READ_LIMIT_CHARS = 14_000;
const MAP_LINE_CHARS = 90;
const MAP_LIMIT_CHARS = 8_000;

type Page = { number: number; text: string };
type Chunk = { doc: number; page: number; text: string; terms: Map<string, number>; length: number };
type IndexedDoc = { name: string; paged: boolean; pages: Page[]; truncated: boolean; chars: number };

const STOPWORDS = new Set(
  "a an and are as at be by can could did do does for from had has have how i if in into is it its me my of on or our so than that the their them then there these they this to was we were what when where which who why will with would you your about tell explain describe give show please also just more some any all".split(
    " ",
  ),
);

function stem(word: string) {
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("es")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

export function terms(text: string) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 1 && !STOPWORDS.has(w)).map(stem);
}

function splitPages(text: string): { paged: boolean; pages: Page[] } {
  const parts = text.split(/^--- Page (\d+) ---$/m);
  if (parts.length > 1) {
    const pages: Page[] = [];
    for (let i = 1; i < parts.length; i += 2) pages.push({ number: Number(parts[i]), text: (parts[i + 1] ?? "").trim() });
    return { paged: true, pages };
  }
  // No page markers: cut into sections at paragraph breaks so they can be cited and read in parts.
  const pages: Page[] = [];
  let current = "";
  for (const para of text.split(/\n{2,}/)) {
    if (current && current.length + para.length > SECTION_CHARS) {
      pages.push({ number: pages.length + 1, text: current.trim() });
      current = "";
    }
    current += `${para}\n\n`;
  }
  if (current.trim()) pages.push({ number: pages.length + 1, text: current.trim() });
  return { paged: false, pages };
}

function chunkPage(text: string) {
  if (text.length <= CHUNK_CHARS) return [text];
  const out: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + CHUNK_CHARS);
    // Prefer to end at a line or sentence break.
    if (end < text.length) {
      const cut = Math.max(text.lastIndexOf("\n", end), text.lastIndexOf(". ", end) + 1);
      if (cut > start + CHUNK_CHARS / 2) end = cut;
    }
    out.push(text.slice(start, end));
    if (end >= text.length) break;
    start = end - CHUNK_OVERLAP;
    // Start the overlap on a word boundary.
    const space = text.indexOf(" ", start);
    if (space !== -1 && space < end) start = space + 1;
  }
  return out;
}

export class DocumentIndex {
  readonly docs: IndexedDoc[];
  private chunks: Chunk[] = [];
  private df = new Map<string, number>();
  private avgLength = 1;

  constructor(documents: AgentDocument[]) {
    this.docs = documents.map((d) => {
      const { paged, pages } = splitPages(d.text);
      return { name: d.name, paged, pages, truncated: d.truncated, chars: d.text.length };
    });
    if (!this.inline) this.build();
  }

  get empty() {
    return this.docs.length === 0;
  }

  /** Whether every document fits in the prompt whole. */
  get inline() {
    return this.docs.reduce((n, d) => n + d.chars, 0) <= INLINE_DOCUMENT_CHARS;
  }

  private build() {
    this.docs.forEach((doc, di) => {
      for (const page of doc.pages) {
        for (const text of chunkPage(page.text)) {
          const tf = new Map<string, number>();
          const words = terms(text);
          for (const w of words) tf.set(w, (tf.get(w) ?? 0) + 1);
          for (const w of tf.keys()) this.df.set(w, (this.df.get(w) ?? 0) + 1);
          this.chunks.push({ doc: di, page: page.number, text, terms: tf, length: words.length || 1 });
        }
      }
    });
    this.avgLength = this.chunks.reduce((n, c) => n + c.length, 0) / (this.chunks.length || 1);
  }

  /** BM25 over the chunks. `doc` limits the search to one document. */
  search(query: string, k = PRELOADED_CHUNKS, doc?: number) {
    if (!this.chunks.length) this.build();
    const q = [...new Set(terms(query))];
    if (!q.length) return [];
    const n = this.chunks.length;
    const scored: { chunk: Chunk; score: number }[] = [];
    for (const chunk of this.chunks) {
      if (doc !== undefined && chunk.doc !== doc) continue;
      let score = 0;
      for (const term of q) {
        const f = chunk.terms.get(term);
        if (!f) continue;
        const df = this.df.get(term) ?? 0;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        score += (idf * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (chunk.length / this.avgLength)));
      }
      if (score > 0) scored.push({ chunk, score });
    }
    scored.sort((a, b) => b.score - a.score);
    // At most two excerpts per page, so results cover more of the document.
    const perPage = new Map<string, number>();
    const out: Chunk[] = [];
    for (const { chunk } of scored) {
      const key = `${chunk.doc}:${chunk.page}`;
      const seen = perPage.get(key) ?? 0;
      if (seen >= 2) continue;
      perPage.set(key, seen + 1);
      out.push(chunk);
      if (out.length >= k) break;
    }
    return out;
  }

  /** Resolves a document reference the model gave: a 1-based number, a name, or part of one. */
  resolve(ref: unknown): number | undefined {
    if (ref === undefined || ref === null || ref === "") return this.docs.length === 1 ? 0 : undefined;
    const s = String(ref).trim();
    const num = Number(s);
    if (Number.isInteger(num) && num >= 1 && num <= this.docs.length) return num - 1;
    const lower = s.toLowerCase();
    const exact = this.docs.findIndex((d) => d.name.toLowerCase() === lower);
    if (exact >= 0) return exact;
    const partial = this.docs.findIndex((d) => d.name.toLowerCase().includes(lower) || lower.includes(d.name.toLowerCase()));
    return partial >= 0 ? partial : undefined;
  }

  private unit(di: number) {
    return this.docs[di].paged ? "Page" : "Section";
  }

  formatChunks(chunks: Chunk[]) {
    return chunks.map((c) => `[${this.docs[c.doc].name} · ${this.unit(c.doc)} ${c.page}]\n${c.text.trim()}`).join("\n\n---\n\n");
  }

  readPages(di: number, from: number, to: number) {
    const doc = this.docs[di];
    const last = doc.pages.at(-1)?.number ?? 0;
    const start = Math.max(1, Math.min(from, last));
    const end = Math.max(start, Math.min(to, last));
    let text = "";
    let readTo = start - 1;
    for (const page of doc.pages) {
      if (page.number < start || page.number > end) continue;
      const block = `--- ${this.unit(di)} ${page.number} ---\n${page.text}\n\n`;
      if (text && text.length + block.length > READ_LIMIT_CHARS) break;
      text += block.length > READ_LIMIT_CHARS ? `${block.slice(0, READ_LIMIT_CHARS)}…\n\n` : block;
      readTo = page.number;
    }
    return {
      document: doc.name,
      from: start,
      to: readTo,
      of: last,
      ...(readTo < end ? { note: `Stopped at ${this.unit(di).toLowerCase()} ${readTo} to keep the result short; read from ${readTo + 1} next if you need more.` } : {}),
      text: text.trim() || "(no text on these pages)",
    };
  }

  /** One short line per page, so the model knows where things are without the full text. */
  private map(di: number) {
    const doc = this.docs[di];
    const budget = Math.max(1_000, Math.floor(MAP_LIMIT_CHARS / this.docs.length));
    const lines: string[] = [];
    let used = 0;
    const step = Math.max(1, Math.ceil((doc.pages.length * (MAP_LINE_CHARS + 12)) / budget));
    for (let i = 0; i < doc.pages.length; i += step) {
      const p = doc.pages[i];
      const line = `${p.number}: ${p.text.replace(/\s+/g, " ").slice(0, MAP_LINE_CHARS)}`;
      used += line.length;
      if (used > budget) break;
      lines.push(line);
    }
    return lines.join("\n");
  }

  /** The stable part of the prompt for these documents (cached across turns). */
  promptSection() {
    if (this.empty) return "";
    if (this.inline) {
      return this.docs
        .map(
          (d, i) =>
            `<document number="${i + 1}" name="${d.name.replace(/"/g, "'")}" ${d.paged ? "pages" : "sections"}="${d.pages.length}"${d.truncated ? ' truncated="true"' : ""}>\n${d.pages
              .map((p) => (d.paged ? `--- Page ${p.number} ---\n${p.text}` : p.text))
              .join("\n\n")}\n</document>`,
        )
        .join("\n\n");
    }
    const maps = this.docs
      .map(
        (d, i) =>
          `<document_map number="${i + 1}" name="${d.name.replace(/"/g, "'")}" ${d.paged ? "pages" : "sections"}="${d.pages.length}"${d.truncated ? ' truncated="true"' : ""}>\n${this.map(i)}\n</document_map>`,
      )
      .join("\n\n");
    return `The attached documents are too long to include whole. Below is a map of each (the first words of each ${this.docs.some((d) => d.paged) ? "page" : "section"}), and further down, excerpts picked for the latest question. To answer:
- If the excerpts answer the question, answer straight away.
- Otherwise call search_documents with specific keywords (several searches in one turn are fine), or read_document_pages for a known range (use the map), then answer.
- For a summary or overview of a whole document, read its pages in a few large ranges, then summarize.
- Never claim something is missing from a document until you have searched for it.

${maps}`;
  }

  /** Excerpts for the current question; changes every request, so it goes after the cached prompt. */
  excerptSection(query: string) {
    if (this.empty || this.inline) return "";
    const hits = this.search(query);
    return hits.length
      ? `<document_excerpts note="Best matches for the latest question, found by keyword search">\n${this.formatChunks(hits)}\n</document_excerpts>`
      : `<document_excerpts>No passages matched the question's keywords; use the tools to search with other words or read pages.</document_excerpts>`;
  }
}

/* -------------------------------------------------------------------------- */
/* Tools                                                                      */
/* -------------------------------------------------------------------------- */

const documentRef = z
  .union([z.string(), z.number()])
  .optional()
  .describe("Document number (1-based) or name. Omit when there is only one document, or to search all.");

const searchInput = z.object({
  query: z.string().min(1).describe("Specific keywords, names or a short phrase to look for. Include synonyms."),
  document: documentRef,
});
const readInput = z.object({
  document: documentRef,
  from_page: z.number().int().min(1).describe("First page (or section) to read."),
  to_page: z.number().int().min(1).optional().describe("Last page to read, inclusive. Defaults to from_page. Long ranges are cut short; the result says where it stopped."),
});

export const DOCUMENT_TOOLS: ChatCompletionFunctionTool[] = [
  {
    type: "function",
    function: {
      name: "search_documents",
      description: "Keyword search over the attached documents. Returns the best matching passages with their page numbers.",
      parameters: z.toJSONSchema(searchInput) as Record<string, unknown>,
    },
  },
  {
    type: "function",
    function: {
      name: "read_document_pages",
      description: "Reads the full text of a range of pages (or sections) of an attached document.",
      parameters: z.toJSONSchema(readInput) as Record<string, unknown>,
    },
  },
];
export const DOCUMENT_TOOL_NAMES = new Set(DOCUMENT_TOOLS.map((t) => t.function.name));

/** Runs a document tool. Returns the tool result and a short label for the chat's step list. */
export function runDocumentTool(index: DocumentIndex, name: string, rawArgs: string): { label: string; result: object } {
  let json: unknown;
  try {
    json = JSON.parse(rawArgs || "{}");
  } catch {
    return { label: "Reading documents", result: { error: "Arguments were not valid JSON." } };
  }
  if (index.empty) return { label: "Reading documents", result: { error: "No documents are attached." } };

  if (name === "search_documents") {
    const args = searchInput.safeParse(json);
    if (!args.success) return { label: "Searching documents", result: { error: "Pass a query string." } };
    const di = args.data.document === undefined ? undefined : index.resolve(args.data.document);
    const hits = index.search(args.data.query, 8, di);
    return {
      label: `Searching “${args.data.query.slice(0, 40)}”`,
      result: hits.length ? { matches: hits.length, passages: index.formatChunks(hits) } : { matches: 0, hint: "Try other keywords or synonyms, or read pages from the document map." },
    };
  }

  if (name === "read_document_pages") {
    const args = readInput.safeParse(json);
    if (!args.success) return { label: "Reading pages", result: { error: "Pass from_page (and optionally to_page and document)." } };
    const di = index.resolve(args.data.document);
    if (di === undefined) {
      return { label: "Reading pages", result: { error: `Name the document: ${index.docs.map((d, i) => `${i + 1} = ${d.name}`).join(", ")}.` } };
    }
    const to = Math.max(args.data.from_page, args.data.to_page ?? args.data.from_page);
    const result = index.readPages(di, args.data.from_page, to);
    const range = result.from === result.to ? `page ${result.from}` : `pages ${result.from}–${result.to}`;
    return { label: `Reading ${range}`, result };
  }

  return { label: name, result: { error: `Unknown tool ${name}.` } };
}
