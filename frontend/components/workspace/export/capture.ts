import { PAGE_HEIGHT, PAGE_WIDTH } from "@/components/workspace/page-surface";

/**
 * Turns rendered pages into files. Pages are drawn by `ExportStage`
 * (offscreen, at full size) and rasterised here one at a time so progress can
 * be reported. The heavy libraries load only when someone exports.
 */

export type ExportScope = "all" | "current";
export type ExportFormat = "pdf" | "image";

export type ExportProgress = { phase: "render" | "package"; done: number; total: number };

/** Pixel ratio of exported images: 2× gives crisp text when zoomed or printed. */
const SCALE = 2;
const TRANSPARENT = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

export class ExportCancelled extends Error {}

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/**
 * Notebook uploads redirect to the storage bucket, which may not allow
 * cross-origin reads; ask the asset route to stream them from this origin.
 * Anything else falls back to the library's own fetch (and a blank image if
 * the other site blocks it).
 */
export async function fetchAsset(url: string): Promise<string | false> {
  const u = new URL(url, window.location.href);
  if (u.origin !== window.location.origin || u.pathname !== "/api/assets") return false;
  u.searchParams.set("inline", "1");
  u.searchParams.delete("download");
  const res = await fetch(u, { credentials: "same-origin" });
  if (!res.ok) return TRANSPARENT;
  return blobToDataUrl(await res.blob());
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/** Waits for fonts and images inside the stage so the capture isn't missing pieces. */
export async function settle(root: HTMLElement) {
  await document.fonts.ready;
  const images = [...root.querySelectorAll("img")].filter((img) => !img.complete);
  await Promise.race([
    Promise.all(images.map((img) => new Promise<void>((r) => ((img.onload = img.onerror = () => r()))))),
    new Promise((r) => setTimeout(r, 8000)),
  ]);
  await nextFrame();
  await nextFrame();
}

/** Rasterises each page node in order. */
export async function capturePages(
  nodes: HTMLElement[],
  onProgress: (p: ExportProgress) => void,
  isCancelled: () => boolean,
): Promise<HTMLCanvasElement[]> {
  const { createContext, destroyContext, domToCanvas } = await import("modern-screenshot");
  const canvases: HTMLCanvasElement[] = [];
  onProgress({ phase: "render", done: 0, total: nodes.length });

  for (const [i, node] of nodes.entries()) {
    if (isCancelled()) throw new ExportCancelled();
    const context = await createContext(node, {
      width: PAGE_WIDTH,
      height: PAGE_HEIGHT,
      scale: SCALE,
      backgroundColor: "#ffffff",
      fetchFn: fetchAsset,
      fetch: { placeholderImage: TRANSPARENT },
      timeout: 20_000,
    });
    try {
      canvases.push(await domToCanvas(context));
    } finally {
      destroyContext(context);
    }
    onProgress({ phase: "render", done: i + 1, total: nodes.length });
  }
  return canvases;
}

const canvasBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode the page."))), type, quality));

export function fileSlug(title: string) {
  return (
    title
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .toLowerCase()
      .slice(0, 60) || "notebook"
  );
}

/** Packages captured pages as one file and returns it with its name. */
export async function packagePages(
  canvases: HTMLCanvasElement[],
  { format, scope, title, pageNumbers }: { format: ExportFormat; scope: ExportScope; title: string; pageNumbers: number[] },
  onProgress: (p: ExportProgress) => void,
  isCancelled: () => boolean,
): Promise<{ blob: Blob; name: string }> {
  const slug = fileSlug(title);
  const suffix = scope === "current" ? `-page-${pageNumbers[0]}` : "";
  const total = canvases.length;
  onProgress({ phase: "package", done: 0, total });

  if (format === "pdf") {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ orientation: "portrait", unit: "px", format: [PAGE_WIDTH, PAGE_HEIGHT], hotfixes: ["px_scaling"], compress: true });
    pdf.setProperties({ title, creator: "Kai NoteBook" });
    for (const [i, canvas] of canvases.entries()) {
      if (isCancelled()) throw new ExportCancelled();
      if (i > 0) pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT], "portrait");
      pdf.addImage(canvas, "JPEG", 0, 0, PAGE_WIDTH, PAGE_HEIGHT, undefined, "FAST");
      onProgress({ phase: "package", done: i + 1, total });
      // Let the progress bar paint between pages.
      await nextFrame();
    }
    return { blob: pdf.output("blob"), name: `${slug}${suffix}.pdf` };
  }

  if (canvases.length === 1) {
    const blob = await canvasBlob(canvases[0], "image/png");
    onProgress({ phase: "package", done: 1, total: 1 });
    return { blob, name: `${slug}${suffix}.png` };
  }

  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const pad = String(Math.max(...pageNumbers)).length;
  for (const [i, canvas] of canvases.entries()) {
    if (isCancelled()) throw new ExportCancelled();
    zip.file(`${slug}-page-${String(pageNumbers[i]).padStart(pad, "0")}.png`, await canvasBlob(canvas, "image/png"));
    onProgress({ phase: "package", done: i + 1, total });
  }
  // PNGs are already compressed; storing them keeps zipping fast.
  const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
  return { blob, name: `${slug}-pages.zip` };
}

export function download({ blob, name }: { blob: Blob; name: string }) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
