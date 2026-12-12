"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { Download04Icon, File01Icon, Files01Icon, FolderZipIcon, Image02Icon, Pdf02Icon } from "@hugeicons/core-free-icons";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { toast } from "@/components/ui/toast";
import {
  ExportCancelled,
  capturePages,
  download,
  packagePages,
  settle,
  type ExportFormat,
  type ExportProgress,
  type ExportScope,
} from "@/components/workspace/export/capture";
import { ElementView } from "@/components/workspace/elements/element-view";
import { InkDefs } from "@/components/workspace/elements/ink-body";
import { PageSurface } from "@/components/workspace/page-surface";
import type { NotebookPage, PageElement } from "@/lib/notebooks/elements";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  pages: NotebookPage[];
  elementsByPage: ReadonlyMap<string, PageElement[]>;
  currentPageId: string;
  currentPageNumber: number;
};

type Job = { scope: ExportScope; format: ExportFormat; pages: { page: NotebookPage; number: number }[] };

/** Export the notebook (or the current page) as a PDF or as images. */
export function ExportDialog({ open, onOpenChange, title, pages, elementsByPage, currentPageId, currentPageNumber }: Props) {
  const [scope, setScope] = useState<ExportScope>("all");
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [job, setJob] = useState<Job | null>(null);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const cancelled = useRef(false);

  const busy = job !== null;
  const multi = scope === "all" && pages.length > 1;

  function start() {
    const list =
      scope === "all"
        ? pages.map((page, i) => ({ page, number: i + 1 }))
        : pages.filter((p) => p.id === currentPageId).map((page) => ({ page, number: currentPageNumber }));
    if (!list.length) return;
    cancelled.current = false;
    setProgress(null);
    setJob({ scope, format, pages: list });
  }

  function cancel() {
    cancelled.current = true;
    setJob(null);
  }

  async function run(nodes: HTMLElement[], stage: HTMLElement, current: Job) {
    const isCancelled = () => cancelled.current;
    try {
      await settle(stage);
      const canvases = await capturePages(nodes, setProgress, isCancelled);
      const file = await packagePages(
        canvases,
        { format: current.format, scope: current.scope, title, pageNumbers: current.pages.map((p) => p.number) },
        setProgress,
        isCancelled,
      );
      if (isCancelled()) return;
      download(file);
      toast.add({ title: "Export ready", description: file.name });
      setJob(null);
      onOpenChange(false);
    } catch (err) {
      if (err instanceof ExportCancelled || isCancelled()) return;
      console.error("Export failed", err);
      setJob(null);
      toast.add({ title: "Export failed", description: "Something went wrong while rendering the pages. Please try again.", type: "error" });
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Closing mid-export cancels it.
        if (!next && busy) cancel();
        onOpenChange(next);
      }}
    >
      <DialogContent className="gap-5 sm:max-w-md" showCloseButton={!busy}>
        {busy ? (
          <ExportProgressView job={job} progress={progress} onCancel={cancel} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Export</DialogTitle>
              <DialogDescription>Download a copy of “{title}” to keep, print or share.</DialogDescription>
            </DialogHeader>

            <fieldset className="space-y-2">
              <legend className="mb-2 text-xs font-medium text-muted-foreground">Pages</legend>
              <div role="radiogroup" aria-label="Pages" className="grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1 ring-1 ring-border/60">
                <Segment active={scope === "all"} onClick={() => setScope("all")} icon={Files01Icon}>
                  Entire notebook
                  <span className="text-muted-foreground tabular-nums">
                    {pages.length} {pages.length === 1 ? "page" : "pages"}
                  </span>
                </Segment>
                <Segment active={scope === "current"} onClick={() => setScope("current")} icon={File01Icon}>
                  Current page
                  <span className="text-muted-foreground tabular-nums">Page {currentPageNumber}</span>
                </Segment>
              </div>
            </fieldset>

            <fieldset>
              <legend className="mb-2 text-xs font-medium text-muted-foreground">Format</legend>
              <div role="radiogroup" aria-label="Format" className="grid gap-2">
                <FormatOption
                  active={format === "pdf"}
                  onClick={() => setFormat("pdf")}
                  icon={Pdf02Icon}
                  tone="text-rose-600 bg-rose-500/10 dark:text-rose-400"
                  title="PDF document"
                  detail={multi ? "All pages in one file, ready to print" : "A single-page PDF"}
                />
                <FormatOption
                  active={format === "image"}
                  onClick={() => setFormat("image")}
                  icon={multi ? FolderZipIcon : Image02Icon}
                  tone="text-sky-600 bg-sky-500/10 dark:text-sky-400"
                  title={multi ? "Images (ZIP)" : "Image (PNG)"}
                  detail={multi ? "One high-resolution PNG per page, zipped" : "A high-resolution PNG of the page"}
                />
              </div>
            </fieldset>

            <DialogFooter>
              <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button size="lg" onClick={start} className="px-4">
                <HugeiconsIcon icon={Download04Icon} size={16} strokeWidth={2} data-icon="inline-start" />
                Export
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>

      {job && <ExportStage key={`${job.scope}-${job.format}`} job={job} elementsByPage={elementsByPage} onReady={run} />}
    </Dialog>
  );
}

function Segment({ active, onClick, icon, children }: { active: boolean; onClick: () => void; icon: IconSvgElement; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-all outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        active ? "bg-background shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <HugeiconsIcon icon={icon} size={18} strokeWidth={1.75} className={cn("shrink-0", active && "text-brand-accent")} />
      <span className="flex min-w-0 flex-col text-xs leading-tight [&>span]:font-normal">{children}</span>
    </button>
  );
}

function FormatOption({
  active,
  onClick,
  icon,
  tone,
  title,
  detail,
}: {
  active: boolean;
  onClick: () => void;
  icon: IconSvgElement;
  tone: string;
  title: string;
  detail: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex items-center gap-3 rounded-xl border p-3 text-left transition-all outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        active ? "border-brand-accent/60 bg-brand-accent/[0.04] ring-1 ring-brand-accent/40" : "hover:bg-muted/60",
      )}
    >
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", tone)}>
        <HugeiconsIcon icon={icon} size={20} strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
      <span
        aria-hidden
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors",
          active ? "border-brand bg-brand" : "border-input",
        )}
      >
        {active && <span className="size-1.5 rounded-full bg-white dark:bg-zinc-900" />}
      </span>
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Progress                                                                   */
/* -------------------------------------------------------------------------- */

function ExportProgressView({ job, progress, onCancel }: { job: Job; progress: ExportProgress | null; onCancel: () => void }) {
  const total = job.pages.length;
  // Rendering is the slow part: 0–85%, packaging the rest.
  const percent = !progress
    ? 2
    : progress.phase === "render"
      ? 2 + (progress.done / Math.max(1, progress.total)) * 83
      : 85 + (progress.done / Math.max(1, progress.total)) * 15;

  const label = !progress
    ? "Preparing pages…"
    : progress.phase === "render"
      ? total === 1
        ? "Rendering page…"
        : `Rendering page ${Math.min(progress.done + 1, total)} of ${total}…`
      : job.format === "pdf"
        ? "Building PDF…"
        : total === 1
          ? "Saving image…"
          : "Creating ZIP…";

  return (
    <>
      <DialogHeader className="items-center pt-2 text-center">
        <span className="relative mb-1 flex size-12 items-center justify-center rounded-2xl bg-brand-accent/10 text-brand-accent">
          <span aria-hidden className="absolute inset-0 animate-ping rounded-2xl bg-brand-accent/10 [animation-duration:2s]" />
          <HugeiconsIcon icon={job.format === "pdf" ? Pdf02Icon : total > 1 ? FolderZipIcon : Image02Icon} size={22} strokeWidth={1.75} />
        </span>
        <DialogTitle>Exporting {job.scope === "all" ? "notebook" : "page"}</DialogTitle>
        <DialogDescription>Keep this tab open. Your download starts when it&apos;s ready.</DialogDescription>
      </DialogHeader>

      <Progress value={Math.round(percent)} aria-label="Export progress" className="gap-2">
        <span role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {label}
        </span>
        <span className="ml-auto text-sm font-medium tabular-nums">{Math.round(percent)}%</span>
      </Progress>

      <DialogFooter>
        <Button variant="outline" size="lg" onClick={onCancel}>
          Cancel
        </Button>
      </DialogFooter>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Offscreen stage                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Draws the pages being exported at full size, off screen, with the same
 * surface and elements the canvas shows (minus selection and editing chrome).
 */
function ExportStage({
  job,
  elementsByPage,
  onReady,
}: {
  job: Job;
  elementsByPage: ReadonlyMap<string, PageElement[]>;
  onReady: (nodes: HTMLElement[], stage: HTMLElement, job: Job) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const nodes = useRef<HTMLElement[]>([]);
  // Snapshot the elements when the export starts, so edits made meanwhile don't re-render the stage.
  const [snapshot] = useState(() => job.pages.map(({ page }) => [...(elementsByPage.get(page.id) ?? [])].sort((a, b) => a.z - b.z)));
  const onReadyRef = useRef(onReady);
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !stageRef.current) return;
    started.current = true;
    onReadyRef.current(nodes.current.filter(Boolean), stageRef.current, job);
  }, [job]);

  const content = useMemo(
    () =>
      job.pages.map(({ page }, i) => (
        <div
          key={page.id}
          ref={(node) => {
            if (node) nodes.current[i] = node;
          }}
          className="relative bg-white"
        >
          {/* Each page carries the ink filters so pencil and chalk strokes survive the capture. */}
          <InkDefs />
          <PageSurface template={page.template} slots={page.slots}>
            {snapshot[i].map((el) => (
              <ElementView key={el.id} el={el} selected={false} editing={false} handles={false} zoom={1} preview />
            ))}
          </PageSurface>
        </div>
      )),
    [job, snapshot],
  );

  return createPortal(
    <div
      ref={stageRef}
      aria-hidden
      inert
      className="pointer-events-none fixed top-0 left-[-200vw] flex flex-col gap-4"
      style={{ contain: "layout paint" }}
    >
      {content}
    </div>,
    document.body,
  );
}
