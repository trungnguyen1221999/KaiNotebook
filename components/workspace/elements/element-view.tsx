"use client";

import { memo, useCallback, useLayoutEffect, useRef, useState } from "react";
import { revealFor } from "@/components/workspace/agent/reveal";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  AiMagicIcon,
  Download04Icon,
  File01Icon,
  FileZipIcon,
  Image01Icon,
  MusicNote01Icon,
  PdfIcon,
  Video01Icon,
} from "@hugeicons/core-free-icons";

import { Spinner } from "@/components/ui/spinner";
import { AUTO_HEIGHT, resizeMode } from "@/components/workspace/element-factory";
import { CodeBody } from "@/components/workspace/elements/code-body";
import { EquationBody } from "@/components/workspace/elements/equation-body";
import { InkBody } from "@/components/workspace/elements/ink-body";
import { LinkBody } from "@/components/workspace/elements/link-body";
import { ListBody } from "@/components/workspace/elements/list-body";
import { localPreviews } from "@/components/workspace/elements/local-previews";
import { TableBody } from "@/components/workspace/elements/table-body";
import { patchData } from "@/components/workspace/use-notebook-doc";
import { useWorkspace } from "@/components/workspace/workspace-context";
import {
  FONT_META,
  INK_CLASS,
  STICKY_CLASS,
  fontOf,
  seatMetrics,
  stickyFontSize,
  textFontSize,
  type MarkColor,
  assetUrl,
  bounds,
  type ElementOf,
  type PageElement,
} from "@/lib/notebooks/elements";
import { cn } from "@/lib/utils";

type ViewProps = {
  el: PageElement;
  selected: boolean;
  editing: boolean;
  /** Show resize handles (single selection, not editing). */
  handles: boolean;
  zoom: number;
  /** Read-only copy (e.g. a sidebar thumbnail): not registered for hit-testing or measuring. */
  preview?: boolean;
};

/** One element on a page, positioned in page pixels. */
export const ElementView = memo(function ElementView({ el, selected, editing, handles, zoom, preview = false }: ViewProps) {
  const ws = useWorkspace();
  const b = bounds(el);
  const auto = AUTO_HEIGHT.has(el.type);
  const ref = useCallback((node: HTMLDivElement | null) => (preview ? undefined : ws.registerNode(el.id, node)), [ws, el.id, preview]);
  // Agent content streaming in: read once on mount, so later renders never restart it.
  const [reveal] = useState(() => (preview ? null : revealFor(el.id)));
  const fade = reveal && el.type !== "ink";

  return (
    <div
      ref={ref}
      data-el={preview ? undefined : el.id}
      data-type={el.type}
      // Lets the page surface hide the printed placeholder this element covers.
      data-fill={(el.type === "text" || el.type === "code") && el.data.fill ? el.data.fill : undefined}
      data-editing={editing || undefined}
      data-selected={selected || undefined}
      // Strokes are hit-tested on their painted path, not their box, until selected.
      className={cn("absolute", selected && !editing && "cursor-move", el.type === "ink" && !selected && "pointer-events-none")}
      style={{
        left: b.x,
        top: b.y,
        width: b.w,
        height: auto || el.type === "sticky" ? undefined : b.h,
        minHeight: el.type === "sticky" ? b.h : undefined,
        animation: fade ? `agent-reveal ${reveal.duration}ms ease-out ${reveal.delay}ms both` : undefined,
      }}
      data-reveal={reveal ? "" : undefined}
    >
      <ElementBody el={el} editing={editing} selected={selected} drawIn={el.type === "ink" ? reveal : null} />
      {selected && <SelectionFrame el={el} zoom={zoom} handles={handles} />}
    </div>
  );
});

function ElementBody({
  el,
  editing,
  selected,
  drawIn,
}: {
  el: PageElement;
  editing: boolean;
  selected: boolean;
  drawIn: { delay: number; duration: number } | null;
}) {
  switch (el.type) {
    case "text":
      return <TextBody el={el} editing={editing} />;
    case "sticky":
      return <StickyBody el={el} editing={editing} />;
    case "shape":
      return <ShapeBody el={el} />;
    case "image":
      return <ImageBody el={el} />;
    case "file":
      return <FileBody el={el} />;
    case "table":
      return <TableBody el={el} editing={editing} />;
    case "link":
      return <LinkBody el={el} selected={selected} />;
    case "code":
      return <CodeBody el={el} editing={editing} />;
    case "equation":
      return <EquationBody el={el} editing={editing} />;
    case "list":
      return <ListBody el={el} editing={editing} />;
    case "ink":
      return <InkBody el={el} drawIn={drawIn} />;
  }
}

/* -------------------------------------------------------------------------- */
/* Selection                                                                  */
/* -------------------------------------------------------------------------- */

const HANDLE_CURSOR: Record<string, string> = {
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  e: "ew-resize",
  w: "ew-resize",
  n: "ns-resize",
  s: "ns-resize",
};

const HANDLE_POS: Record<string, [string, string]> = {
  nw: ["0%", "0%"],
  n: ["50%", "0%"],
  ne: ["100%", "0%"],
  e: ["100%", "50%"],
  se: ["100%", "100%"],
  s: ["50%", "100%"],
  sw: ["0%", "100%"],
  w: ["0%", "50%"],
};

/** Outline and resize handles, sized to stay constant on screen at any zoom. */
function SelectionFrame({ el, zoom, handles }: { el: PageElement; zoom: number; handles: boolean }) {
  const s = 1 / zoom;
  const mode = resizeMode(el);
  const handle = 9 * s;
  const handleClass =
    "pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 border-brand-accent bg-white shadow-sm dark:bg-zinc-900";

  if (mode === "line" && el.type === "shape") {
    const b = bounds(el);
    const start = { x: el.x - b.x, y: el.y - b.y };
    const end = { x: start.x + el.w, y: start.y + el.h };
    return (
      <div data-selection-frame="" className="pointer-events-none absolute inset-0">
        {(
          [
            ["start", start],
            ["end", end],
          ] as const
        ).map(([id, p]) => (
          // Endpoints mark the selection; they're draggable only when this is the only selected item.
          <span
            key={id}
            data-handle={handles ? id : undefined}
            className={cn(handleClass, "rounded-full", !handles && "pointer-events-none bg-brand-accent")}
            style={{
              left: p.x,
              top: p.y,
              width: handles ? handle + 2 * s : 7 * s,
              height: handles ? handle + 2 * s : 7 * s,
              borderWidth: handles ? 1.5 * s : 0,
              cursor: "crosshair",
            }}
          />
        ))}
      </div>
    );
  }

  const positions = mode === "width" ? ["e", "w"] : mode === "free" ? Object.keys(HANDLE_POS) : mode === "aspect" ? ["nw", "ne", "se", "sw"] : [];

  return (
    <div
      data-selection-frame=""
      className="pointer-events-none absolute border-brand-accent"
      style={{ inset: -4 * s, borderWidth: 1.5 * s, borderRadius: 5 * s }}
    >
      {handles &&
        positions.map((id) => (
          <span
            key={id}
            data-handle={id}
            className={cn(handleClass, "rounded-[3px]")}
            style={{
              left: HANDLE_POS[id][0],
              top: HANDLE_POS[id][1],
              width: id === "e" || id === "w" ? 6 * s : handle,
              height: id === "e" || id === "w" ? 18 * s : handle,
              borderWidth: 1.5 * s,
              borderRadius: 3 * s,
              cursor: HANDLE_CURSOR[id],
            }}
          />
        ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Editable text                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Plain text that becomes a contenteditable while editing. The editable is
 * uncontrolled (React never rewrites its text), so the caret never jumps.
 */
export function EditableText({
  value,
  editing,
  onChange,
  className,
  placeholder,
  autoFocus = true,
  mark,
}: {
  value: string;
  editing: boolean;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  autoFocus?: boolean;
  /** Highlighter swiped behind the text (not while editing). */
  mark?: MarkColor;
}) {
  if (!editing) {
    return (
      <div className={cn("break-words whitespace-pre-wrap", className)}>
        {mark && value ? <span className={cn("marker-mark", `marker-${mark}`)}>{value}</span> : value || "​"}
      </div>
    );
  }
  return <EditingText initial={value} onChange={onChange} className={className} placeholder={placeholder} autoFocus={autoFocus} />;
}

function EditingText({
  initial,
  onChange,
  className,
  placeholder,
  autoFocus,
}: {
  initial: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  autoFocus: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [start] = useState(initial);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.textContent = start;
    if (!autoFocus) return;
    node.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }, [start, autoFocus]);

  return (
    <div
      ref={ref}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-multiline
      spellCheck
      data-placeholder={placeholder}
      onInput={(e) => onChange(e.currentTarget.innerText.replace(/\n$/, ""))}
      className={cn(
        "cursor-text break-words whitespace-pre-wrap outline-none select-text",
        "empty:before:pointer-events-none empty:before:text-current/35 empty:before:content-[attr(data-placeholder)]",
        className,
      )}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Text & sticky                                                              */
/* -------------------------------------------------------------------------- */

function TextBody({ el, editing }: { el: ElementOf<"text">; editing: boolean }) {
  const ws = useWorkspace();
  const font = fontOf(el.data);
  const meta = FONT_META[font];
  const fontSize = textFontSize(el.data);
  // Seated on a template's rules: lines are spaced to the rule pitch, shifted so
  // baselines rest on the rules, with the box kept a whole number of lines tall.
  const seat = seatMetrics(el.data, fontSize);
  return (
    <div
      style={{
        fontSize,
        lineHeight: seat ? `${seat.pitch}px` : meta.leading,
        ...(seat ? { paddingTop: seat.shift, marginBottom: -seat.shift } : {}),
      }}
    >
      <EditableText
        value={el.data.text}
        editing={editing}
        mark={el.data.mark}
        placeholder="Type something…"
        onChange={(text) => ws.update((d) => patchData(d, el.id, { text }), { record: false })}
        className={cn(
          seat ? "px-1" : "px-1 py-0.5",
          meta.className,
          el.data.inverse ? "text-white" : INK_CLASS[el.data.color],
          el.data.size === "lg" && (font === "hand" ? "font-bold" : font === "print" ? "" : "font-semibold tracking-tight"),
          el.data.align === "center" && "text-center",
        )}
      />
    </div>
  );
}

function StickyBody({ el, editing }: { el: ElementOf<"sticky">; editing: boolean }) {
  const ws = useWorkspace();
  return (
    <div
      className={cn(
        "flex flex-col shadow-[0_1px_2px_rgb(0_0_0/0.06),0_8px_20px_-8px_rgb(0_0_0/0.25)] ring-1 ring-black/[0.04] dark:shadow-black/40 dark:ring-white/[0.06]",
        // Quick notes grow with their text, so a short estimate never cuts an explanation off.
        el.data.note ? "relative gap-1 rounded-lg p-3" : "absolute inset-0 rounded-[3px] p-4",
        STICKY_CLASS[el.data.color],
      )}
      style={{ fontSize: stickyFontSize(el.data), minHeight: el.data.note ? el.h : undefined }}
    >
      {el.data.note && (
        <span className="flex items-center gap-1 font-sans text-[11px] leading-4 font-semibold opacity-70">
          <HugeiconsIcon icon={AiMagicIcon} size={12} strokeWidth={2} />
          Quick note
        </span>
      )}
      <EditableText
        value={el.data.text}
        editing={editing}
        placeholder="Write a note…"
        onChange={(text) => ws.update((d) => patchData(d, el.id, { text }), { record: false })}
        className={cn(el.data.note ? "leading-snug" : "min-h-full flex-1 leading-snug", FONT_META[fontOf(el.data)].className, fontOf(el.data) === "sans" && "font-medium")}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Shapes                                                                     */
/* -------------------------------------------------------------------------- */

export function ShapeBody({ el }: { el: ElementOf<"shape"> }) {
  const { kind, color, stroke, fill } = el.data;
  const b = bounds(el);
  const half = stroke / 2;

  if (kind === "line" || kind === "arrow") {
    const x1 = el.x - b.x;
    const y1 = el.y - b.y;
    const x2 = x1 + el.w;
    const y2 = y1 + el.h;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const head = 10 + stroke * 2.2;
    const spread = Math.PI / 7;
    const arrow =
      kind === "arrow"
        ? `M ${x2 - head * Math.cos(angle - spread)} ${y2 - head * Math.sin(angle - spread)} L ${x2} ${y2} L ${x2 - head * Math.cos(angle + spread)} ${y2 - head * Math.sin(angle + spread)}`
        : null;
    return (
      <svg className={cn("absolute top-0 left-0 overflow-visible", INK_CLASS[color])} width={Math.max(b.w, 1)} height={Math.max(b.h, 1)} aria-hidden>
        {/* Wide invisible stroke makes thin lines easy to grab. */}
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={Math.max(16, stroke + 12)} strokeLinecap="round" pointerEvents="stroke" />
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" />
        {arrow && <path d={arrow} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
    );
  }

  const w = Math.max(b.w - stroke, 1);
  const h = Math.max(b.h - stroke, 1);
  const common = {
    stroke: "currentColor",
    strokeWidth: stroke,
    fill: "currentColor",
    fillOpacity: fill ? 0.14 : 0,
  };
  return (
    <svg className={cn("absolute inset-0 size-full overflow-visible", INK_CLASS[color])} aria-hidden>
      {kind === "rect" ? (
        <rect x={half} y={half} width={w} height={h} rx={Math.min(10, w / 4, h / 4)} {...common} />
      ) : (
        <ellipse cx={b.w / 2} cy={b.h / 2} rx={w / 2} ry={h / 2} {...common} />
      )}
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Uploads                                                                    */
/* -------------------------------------------------------------------------- */

function ImageBody({ el }: { el: ElementOf<"image"> }) {
  const src = localPreviews.get(el.id) ?? (el.data.key ? assetUrl(el.data.key) : undefined);
  return (
    <div className="absolute inset-0 overflow-hidden rounded-md bg-zinc-100 ring-1 ring-black/[0.06] dark:bg-zinc-800 dark:ring-white/[0.08]">
      {src && (
        // eslint-disable-next-line @next/next/no-img-element -- private, signed asset URLs
        <img src={src} alt={el.data.name} draggable={false} className="size-full object-cover" />
      )}
      {el.data.uploading && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/50 backdrop-blur-[1px] dark:bg-black/40">
          <span className="flex items-center gap-2 rounded-full bg-background/90 px-3 py-1.5 text-xs font-medium shadow-sm">
            <Spinner className="size-3.5" /> Uploading…
          </span>
        </div>
      )}
    </div>
  );
}

function fileIcon(name: string, mime: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (mime === "application/pdf" || ext === "pdf") return { icon: PdfIcon, tone: "bg-rose-500/10 text-rose-600 dark:text-rose-400" };
  if (mime.startsWith("image/")) return { icon: Image01Icon, tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400" };
  if (mime.startsWith("video/")) return { icon: Video01Icon, tone: "bg-brand-accent/10 text-brand-accent" };
  if (mime.startsWith("audio/")) return { icon: MusicNote01Icon, tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400" };
  if (["zip", "rar", "7z", "gz", "tar"].includes(ext)) return { icon: FileZipIcon, tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" };
  return { icon: File01Icon, tone: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300" };
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function FileBody({ el }: { el: ElementOf<"file"> }) {
  const { icon, tone } = fileIcon(el.data.name, el.data.mime);
  const ext = el.data.name.includes(".") ? el.data.name.split(".").pop()!.toUpperCase() : "FILE";
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-background p-3 shadow-sm">
      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-lg", tone)}>
        <HugeiconsIcon icon={icon} size={22} strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground" title={el.data.name}>
          {el.data.name}
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {el.data.uploading ? "Uploading…" : `${ext.slice(0, 6)} · ${formatBytes(el.data.size)}`}
        </p>
      </div>
      {el.data.uploading ? (
        <Spinner className="mr-2 size-4 text-muted-foreground" />
      ) : (
        <a
          data-interactive
          href={assetUrl(el.data.key, el.data.name)}
          download={el.data.name}
          aria-label={`Download ${el.data.name}`}
          title="Download"
          className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <HugeiconsIcon icon={Download04Icon} size={18} strokeWidth={1.75} />
        </a>
      )}
    </div>
  );
}
