import { contextElement, describeElement, readingOrder } from "@/components/workspace/agent/page-context";
import type { Rect } from "@/components/workspace/element-factory";
import { fetchAsset, settle } from "@/components/workspace/export/capture";
import { SELECTION_IMAGE_LIMIT, SELECTION_TEXT_LIMIT, type AgentDocument, type SelectionContent } from "@/lib/agent/protocol";
import { assetUrl, bounds, isAuthorable, type ElementOf, type NotebookDoc, type PageElement } from "@/lib/notebooks/elements";

/**
 * Turns the AI cursor's selection into something a model can read: typed
 * content as text, files as documents, and everything drawn or pictured
 * (handwriting, shapes, diagrams, images, scanned PDFs) as images.
 */

export type CapturedSelection = SelectionContent & {
  documents: AgentDocument[];
  /** Selected things that could not be read, worded for the user. */
  problems: string[];
};

type Env = {
  measure: (el: PageElement) => Rect | null;
  nodeOf: (id: string) => HTMLElement | undefined;
};

/** Longest side of a snapshot, in pixels. */
const SNAPSHOT_MAX = 1536;
const SNAPSHOT_PAD = 16;
/** Keeps a snapshot under the API's per-image limit. */
const IMAGE_CHARS = 1_200_000;
/** Pages of a scanned PDF (no text layer) shown to the model. */
const SCANNED_PAGES = 3;

const isVisual = (el: PageElement) => el.type === "ink" || el.type === "shape" || el.type === "image";

/** Short name for what is selected: "Image", "Handwriting", "3 items". */
export function selectionLabel(els: PageElement[]): string {
  if (els.length && els.every((el) => el.type === "ink")) return "Handwriting or drawing";
  if (els.length !== 1) return `${els.length} items`;
  const el = els[0];
  if (el.type === "file" || el.type === "image") return el.data.name;
  if (el.type === "text" || el.type === "sticky") {
    const text = el.data.text.replace(/\s+/g, " ").trim();
    return text.length > 36 ? `${text.slice(0, 36)}…` : text || "Text";
  }
  return el.type[0].toUpperCase() + el.type.slice(1);
}

/**
 * The stroke's neighbours, stroke to stroke: a word or drawing is many ink
 * elements, and one click should pick all of it.
 */
export function inkCluster(doc: NotebookDoc, id: string): string[] {
  const GAP = 18;
  const start = doc.elements.find((el) => el.id === id);
  if (start?.type !== "ink") return [id];
  if (start.data.tool === "highlighter") return [id];
  const rest = new Set(doc.elements.filter((el) => el.type === "ink" && el.pageId === start.pageId && el.data.tool !== "highlighter" && el.id !== id));
  const found = [id];
  const queue = [bounds(start)];
  while (queue.length) {
    const a = queue.pop()!;
    for (const el of rest) {
      const b = bounds(el);
      if (b.x > a.x + a.w + GAP || a.x > b.x + b.w + GAP || b.y > a.y + a.h + GAP || a.y > b.y + b.h + GAP) continue;
      rest.delete(el);
      found.push(el.id);
      queue.push(b);
    }
  }
  return found;
}

/** The smallest stroke whose box is under (or almost under) a point, or null. */
export function inkNear(doc: NotebookDoc, pageId: string, p: { x: number; y: number }): string | null {
  const REACH = 8;
  let best: { id: string; area: number } | null = null;
  for (const el of doc.elements) {
    if (el.type !== "ink" || el.pageId !== pageId) continue;
    const b = bounds(el);
    if (p.x < b.x - REACH || p.x > b.x + b.w + REACH || p.y < b.y - REACH || p.y > b.y + b.h + REACH) continue;
    const area = b.w * b.h;
    if (!best || area < best.area) best = { id: el.id, area };
  }
  return best?.id ?? null;
}

function selectionText(doc: NotebookDoc, els: PageElement[], env: Env): string {
  const lines: string[] = [];
  for (const [i, page] of doc.pages.entries()) {
    const onPage = els.filter((el) => el.pageId === page.id).sort(readingOrder);
    if (!onPage.length) continue;
    lines.push(`Page ${i + 1}:`);
    let ink = 0;
    for (const el of onPage) {
      if (el.type === "ink") ink++;
      else if (isAuthorable(el.type) && el.type !== "shape") lines.push(`- ${JSON.stringify(contextElement(el, env.measure))}`);
      else lines.push(`- ${describeElement(el)} (id ${el.id})`);
    }
    if (ink) lines.push(`- ${ink} ink stroke${ink === 1 ? "" : "s"} (handwriting or drawing; see the image)`);
  }
  const text = lines.join("\n");
  return text.length > SELECTION_TEXT_LIMIT ? `${text.slice(0, SELECTION_TEXT_LIMIT)}…` : text;
}

/** A JPEG small enough to send, lowering quality and then size as needed. */
function toJpeg(canvas: HTMLCanvasElement): string {
  for (const quality of [0.88, 0.7, 0.5]) {
    const url = canvas.toDataURL("image/jpeg", quality);
    if (url.length <= IMAGE_CHARS) return url;
  }
  const small = document.createElement("canvas");
  small.width = Math.round(canvas.width / 2);
  small.height = Math.round(canvas.height / 2);
  small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
  return small.toDataURL("image/jpeg", 0.6);
}

/** Draws just the selected elements of one page, cropped to them. */
async function snapshot(els: PageElement[], env: Env): Promise<string | null> {
  const nodes = [...els].sort((a, b) => a.z - b.z).flatMap((el) => env.nodeOf(el.id) ?? []);
  if (!nodes.length) return null;
  const boxes = els.map((el) => env.measure(el) ?? bounds(el));
  const x = Math.min(...boxes.map((b) => b.x)) - SNAPSHOT_PAD;
  const y = Math.min(...boxes.map((b) => b.y)) - SNAPSHOT_PAD;
  const w = Math.ceil(Math.max(...boxes.map((b) => b.x + b.w)) + SNAPSHOT_PAD - x);
  const h = Math.ceil(Math.max(...boxes.map((b) => b.y + b.h)) + SNAPSHOT_PAD - y);

  // Copies of the rendered elements, offscreen at full size whatever the zoom.
  const host = document.createElement("div");
  host.inert = true;
  host.setAttribute("aria-hidden", "true");
  Object.assign(host.style, { position: "fixed", top: "0", left: "-200vw", contain: "layout paint", pointerEvents: "none" });
  const frame = document.createElement("div");
  frame.className = "relative overflow-hidden bg-white text-zinc-900 select-none dark:bg-zinc-900 dark:text-zinc-100";
  Object.assign(frame.style, { width: `${w}px`, height: `${h}px` });
  const layer = document.createElement("div");
  Object.assign(layer.style, { position: "absolute", left: `${-x}px`, top: `${-y}px`, width: "816px", height: "1056px" });
  // Pencil and chalk textures must live inside what is captured.
  const defs = document.querySelector("[data-ink-defs]");
  if (defs) frame.append(defs.cloneNode(true));
  for (const node of nodes) {
    const copy = node.cloneNode(true) as HTMLElement;
    copy.style.animation = "none";
    copy.removeAttribute("data-el");
    copy.querySelectorAll("[data-selection-frame], iframe, video").forEach((n) => n.remove());
    layer.append(copy);
  }
  frame.append(layer);
  host.append(frame);
  document.body.append(host);

  try {
    await settle(frame);
    const { createContext, destroyContext, domToCanvas } = await import("modern-screenshot");
    const context = await createContext(frame, {
      width: w,
      height: h,
      scale: Math.min(3, SNAPSHOT_MAX / Math.max(w, h)),
      backgroundColor: getComputedStyle(frame).backgroundColor,
      fetchFn: fetchAsset,
      timeout: 15_000,
    });
    try {
      return toJpeg(await domToCanvas(context));
    } finally {
      destroyContext(context);
    }
  } finally {
    host.remove();
  }
}

/** Files already read this session, by storage key. */
const readFiles = new Map<string, { document: AgentDocument } | { pages: string[] }>();

/** A selected file's text or, for a PDF without any, pictures of its first pages. */
async function readFile(el: ElementOf<"file">): Promise<{ document: AgentDocument } | { pages: string[] } | { error: string }> {
  const { key, name, mime } = el.data;
  if (el.data.uploading || !key) return { error: `“${name}” is still uploading.` };
  const known = readFiles.get(key);
  if (known) return known;

  const res = await fetch("/api/agent/document", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key, name }),
  }).catch(() => null);
  if (!res) return { error: `Couldn't load “${name}”. Check your connection.` };
  const data = (await res.json().catch(() => null)) as (AgentDocument & { error?: string }) | null;
  if (res.ok && data && !data.error) {
    const result = { document: data };
    readFiles.set(key, result);
    return result;
  }

  // No text layer: show the pages themselves.
  if (res.status === 422 && (mime === "application/pdf" || /\.pdf$/i.test(name))) {
    try {
      const file = await fetch(`${assetUrl(key)}&inline=1`);
      if (!file.ok) throw new Error(`HTTP ${file.status}`);
      const { getDocumentProxy, renderPageAsImage } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
      try {
        const pages: string[] = [];
        for (let n = 1; n <= Math.min(pdf.numPages, SCANNED_PAGES); n++) {
          const page = (await pdf.getPage(n)).getViewport({ scale: 1 });
          const scale = 1200 / Math.max(page.width, page.height);
          const url = await renderPageAsImage(pdf, n, { scale, format: "jpeg", quality: 0.75, toDataURL: true });
          if (url.length <= IMAGE_CHARS) pages.push(url);
        }
        if (pages.length) {
          const result = { pages };
          readFiles.set(key, result);
          return result;
        }
      } finally {
        await pdf.loadingTask.destroy();
      }
    } catch (err) {
      console.error("Could not show the PDF's pages", err);
    }
  }
  return { error: `${name}: ${data?.error ?? "couldn't be read."}` };
}

/** Reads everything selected. Throws when none of it can be read. */
export async function captureSelection(doc: NotebookDoc, els: PageElement[], env: Env): Promise<CapturedSelection> {
  const images: string[] = [];
  const documents: AgentDocument[] = [];
  const problems: string[] = [];

  // Snapshots start now, before the selection changes; files load alongside.
  const visualPages = doc.pages.map((p) => els.filter((el) => el.pageId === p.id)).filter((list) => list.some(isVisual));
  const shots = (async () => {
    const out: string[] = [];
    for (const list of visualPages.slice(0, SELECTION_IMAGE_LIMIT)) {
      const url = await snapshot(list, env).catch((err) => {
        console.error("Could not capture the selection", err);
        return null;
      });
      if (url) out.push(url);
      else problems.push("The drawings or images in the selection couldn't be read.");
    }
    return out;
  })();
  const files = els.filter((el): el is ElementOf<"file"> => el.type === "file");
  const [taken, read] = await Promise.all([shots, Promise.all(files.slice(0, 3).map(readFile))]);
  if (files.length > 3) problems.push("Only the first 3 files were read.");

  images.push(...taken);
  let text = selectionText(doc, els, env);
  read.forEach((r, i) => {
    if ("document" in r) documents.push(r.document);
    else if ("pages" in r) {
      const room = r.pages.slice(0, SELECTION_IMAGE_LIMIT - images.length);
      images.push(...room);
      if (room.length) text += `\n(Images ${images.length - room.length + 1}–${images.length}: the first pages of the scanned file “${files[i].data.name}”.)`;
    } else problems.push(r.error);
  });

  const readable = images.length || documents.length || els.some((el) => isAuthorable(el.type) && el.type !== "shape");
  if (!readable) throw new Error(problems[0] ?? "The selection couldn't be read.");
  return { text: text.slice(0, SELECTION_TEXT_LIMIT), images, documents, problems };
}
