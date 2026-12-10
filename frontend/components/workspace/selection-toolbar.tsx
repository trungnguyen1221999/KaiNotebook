"use client";

import { useRef } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  CheckListIcon,
  ColumnDeleteIcon,
  ColumnInsertIcon,
  Copy01Icon,
  Delete02Icon,
  Download04Icon,
  LayerBringToFrontIcon,
  LayerSendToBackIcon,
  LeftToRightListBulletIcon,
  LeftToRightListNumberIcon,
  PaintBucketIcon,
  Refresh01Icon,
  RowDeleteIcon,
  RowInsertIcon,
} from "@hugeicons/core-free-icons";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ToolButton } from "@/components/workspace/tool-button";
import { useFloatOverSelection } from "@/components/workspace/use-float-over-selection";
import { mapElements } from "@/components/workspace/use-notebook-doc";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  FONT_META,
  INK_COLORS,
  INK_SWATCH,
  TEXT_FONTS,
  fontOf,
  type TextFont,
  STICKY_COLORS,
  STICKY_SWATCH,
  STROKE_WIDTHS,
  TEXT_SIZES,
  assetUrl,
  type ElementData,
  type InkColor,
  type PageElement,
  type TextSize,
} from "@/lib/notebooks/elements";
import { cn } from "@/lib/utils";

type Props = {
  elements: PageElement[];
  editing: boolean;
  scrollEl: React.RefObject<HTMLElement | null>;
  onDuplicate: () => void;
  onDelete: () => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
};

/** Floating controls above the selection, in screen space so they stay readable at any zoom. */
export function SelectionToolbar({ elements, editing, scrollEl, onDuplicate, onDelete, onBringToFront, onSendToBack }: Props) {
  const ws = useWorkspace();
  const ref = useRef<HTMLDivElement>(null);
  const ids = elements.map((el) => el.id);

  useFloatOverSelection(ref, elements, scrollEl);

  const apply = (fn: (el: PageElement) => PageElement) => ws.update((d) => mapElements(d, ids, fn));
  const setData = <T extends PageElement["type"]>(type: T, patch: Partial<ElementData[T]>) =>
    apply((el) => (el.type === type ? ({ ...el, data: { ...el.data, ...patch } } as PageElement) : el));

  const types = new Set(elements.map((el) => el.type));
  const only = types.size === 1 ? elements[0] : null;
  const allInk = [...types].every((t) => t === "text" || t === "shape");
  const shapes = elements.filter((el) => el.type === "shape");

  const groups: React.ReactNode[] = [];

  if (only?.type === "sticky") {
    groups.push(
      <Swatches
        key="sticky"
        label="Note colour"
        options={STICKY_COLORS.map((c) => ({ id: c, className: STICKY_SWATCH[c] }))}
        value={only.data.color}
        onChange={(color) => setData("sticky", { color })}
      />,
    );
  }

  if (allInk) {
    const current = elements[0].type === "text" || elements[0].type === "shape" ? elements[0].data.color : undefined;
    groups.push(
      <Swatches
        key="ink"
        label="Colour"
        options={INK_COLORS.map((c) => ({ id: c, className: INK_SWATCH[c] }))}
        value={current}
        onChange={(color) => apply((el) => (el.type === "text" || el.type === "shape" ? ({ ...el, data: { ...el.data, color } } as PageElement) : el))}
      />,
    );
  }

  if (types.size === 1 && only?.type === "ink") {
    const current = only.data.color;
    groups.push(
      <Swatches
        key="ink-stroke"
        label="Stroke colour"
        options={INK_COLORS.map((c) => ({ id: c, className: INK_SWATCH[c] }))}
        value={(INK_COLORS as readonly string[]).includes(current) && elements.every((el) => el.type === "ink" && el.data.color === current) ? (current as InkColor) : undefined}
        onChange={(color) => apply((el) => (el.type === "ink" ? { ...el, data: { ...el.data, color } } : el))}
      />,
    );
  }

  // Text, lists and notes share the font picker; a mixed selection changes them all at once.
  if (elements.every((el) => el.type === "text" || el.type === "list" || el.type === "sticky")) {
    const fonts = new Set(elements.map((el) => fontOf(el.data)));
    groups.push(
      <FontMenu
        key="font"
        value={fonts.size === 1 ? [...fonts][0] : null}
        onChange={(font) =>
          apply((el) => (el.type === "text" || el.type === "list" || el.type === "sticky" ? ({ ...el, data: { ...el.data, font } } as PageElement) : el))
        }
      />,
    );
  }

  if (only?.type === "text") {
    groups.push(
      <Segmented
        key="size"
        label="Text size"
        value={only.data.size}
        options={(Object.keys(TEXT_SIZES) as TextSize[]).map((s) => ({ id: s, label: s === "sm" ? "S" : s === "md" ? "M" : "L" }))}
        onChange={(size) => setData("text", { size })}
      />,
    );
  }

  if (shapes.length === elements.length && only?.type === "shape") {
    const filled = only.data.kind === "rect" || only.data.kind === "ellipse";
    groups.push(
      <div key="stroke" className="flex items-center gap-0.5">
        <Segmented
          label="Stroke width"
          value={String(only.data.stroke)}
          options={STROKE_WIDTHS.map((w) => ({ id: String(w), label: <span className="block rounded-full bg-current" style={{ width: 14, height: Math.max(2, w / 1.4) }} /> }))}
          onChange={(w) => setData("shape", { stroke: Number(w) })}
        />
        {filled && (
          <ToolButton
            icon={PaintBucketIcon}
            label={only.data.fill ? "Remove fill" : "Fill shape"}
            side="top"
            active={only.data.fill}
            onClick={() => setData("shape", { fill: !only.data.fill })}
          />
        )}
      </div>,
    );
  }

  if (only?.type === "list") {
    const styles: { id: ElementData["list"]["style"]; label: string; icon: IconSvgElement }[] = [
      { id: "bullet", label: "Bulleted list", icon: LeftToRightListBulletIcon },
      { id: "number", label: "Numbered list", icon: LeftToRightListNumberIcon },
      { id: "check", label: "Checklist", icon: CheckListIcon },
    ];
    groups.push(
      <div key="list" className="flex items-center gap-0.5">
        {styles.map((s) => (
          <ToolButton key={s.id} icon={s.icon} label={s.label} side="top" active={only.data.style === s.id} onClick={() => setData("list", { style: s.id })} />
        ))}
      </div>,
    );
  }

  if (only?.type === "table") {
    const rows = only.data.rows;
    const cols = rows[0]?.length ?? 0;
    const setRows = (next: string[][]) => setData("table", { rows: next });
    groups.push(
      <div key="table" className="flex items-center gap-0.5">
        <ToolButton icon={RowInsertIcon} label="Add row" side="top" disabled={rows.length >= 40} onClick={() => setRows([...rows, Array(cols).fill("")])} />
        <ToolButton icon={RowDeleteIcon} label="Remove last row" side="top" disabled={rows.length <= 1} onClick={() => setRows(rows.slice(0, -1))} />
        <ToolButton icon={ColumnInsertIcon} label="Add column" side="top" disabled={cols >= 12} onClick={() => setRows(rows.map((r) => [...r, ""]))} />
        <ToolButton icon={ColumnDeleteIcon} label="Remove last column" side="top" disabled={cols <= 1} onClick={() => setRows(rows.map((r) => r.slice(0, -1)))} />
      </div>,
    );
  }

  if (only?.type === "link" && only.data.status !== "loading") {
    groups.push(<ToolButton key="refresh" icon={Refresh01Icon} label="Refresh preview" side="top" onClick={() => ws.refreshLink(only.id)} />);
  }

  if (only?.type === "image" && only.data.key) {
    groups.push(
      <Tooltip key="download">
        <TooltipTrigger
          render={
            <a
              href={assetUrl(only.data.key, only.data.name)}
              download={only.data.name}
              aria-label="Download image"
              className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          }
        >
          <HugeiconsIcon icon={Download04Icon} size={18} strokeWidth={1.75} />
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={8}>
          Download
        </TooltipContent>
      </Tooltip>,
    );
  }

  groups.push(
    <div key="common" className="flex items-center gap-0.5">
      <ToolButton icon={LayerBringToFrontIcon} label="Bring to front" side="top" onClick={onBringToFront} />
      <ToolButton icon={LayerSendToBackIcon} label="Send to back" side="top" onClick={onSendToBack} />
      <ToolButton icon={Copy01Icon} label="Duplicate" shortcut="⌘ D" side="top" onClick={onDuplicate} />
      <ToolButton
        icon={Delete02Icon}
        label="Delete"
        shortcut="⌫"
        side="top"
        onClick={onDelete}
        className="hover:bg-destructive/10 hover:text-destructive"
      />
    </div>,
  );

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label="Selection"
      // Keep focus (and the caret) in whatever is being edited. This must be mousedown, not
      // pointerdown: cancelling pointerdown suppresses mousedown, which menus (the font picker) open on.
      onMouseDown={(e) => e.preventDefault()}
      style={{ visibility: "hidden" }}
      className={cn(
        "fixed top-0 left-0 z-10 flex items-center gap-1 rounded-xl border bg-background/95 p-1 shadow-lg shadow-black/[0.08] backdrop-blur-xl dark:shadow-black/40",
        editing && "opacity-95",
      )}
    >
      {groups.map((g, i) => (
        <div key={i} className="flex items-center gap-1">
          {i > 0 && <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />}
          {g}
        </div>
      ))}
    </div>
  );
}

function Swatches<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; className: string }[];
  value: T | undefined;
  onChange: (id: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          aria-label={o.id}
          title={o.id[0].toUpperCase() + o.id.slice(1)}
          onClick={() => onChange(o.id)}
          className="flex size-7 items-center justify-center rounded-lg outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span
            className={cn(
              "size-4 rounded-full ring-offset-2 ring-offset-background transition-all",
              o.className,
              value === o.id ? "scale-110 ring-2 ring-foreground/70" : "ring-1 ring-black/10 dark:ring-white/15",
            )}
          />
        </button>
      ))}
    </div>
  );
}

function FontMenu({ value, onChange }: { value: TextFont | null; onChange: (font: TextFont) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Font: ${value ? FONT_META[value].label : "Mixed"}`}
        className="flex h-8 items-center gap-1 rounded-lg px-2 text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted"
      >
        <span className={cn("text-[15px] leading-none", value && FONT_META[value].className)}>Aa</span>
        <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
          <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={8} className="w-44">
        {TEXT_FONTS.map((f) => (
          <DropdownMenuItem key={f} onClick={() => onChange(f)}>
            <span className={cn("flex-1 text-[15px]", FONT_META[f].className, f === "hand" && "text-[19px]")}>{FONT_META[f].label}</span>
            {value === f && (
              <svg viewBox="0 0 12 12" className="size-3.5" aria-hidden>
                <path d="M2.5 6.2 5 8.5 9.5 3.5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: React.ReactNode }[];
  onChange: (id: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            "flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 text-xs font-semibold text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
            value === o.id && "bg-muted text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
