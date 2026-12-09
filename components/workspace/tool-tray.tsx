"use client";

import { useId, useRef, useState } from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { ArrowUpRight01Icon, CircleIcon, DragDropHorizontalIcon, DragDropVerticalIcon, LineIcon, Redo02Icon, SquareIcon, Undo02Icon } from "@hugeicons/core-free-icons";

import { Kbd } from "@/components/ui/kbd";
import { Slider } from "@/components/ui/slider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StrokePreview } from "@/components/workspace/elements/ink-body";
import { ToolButton } from "@/components/workspace/tool-button";
import type { DockHandleProps, TrayDockSide } from "@/components/workspace/tray-dock";
import type { WorkspaceTool } from "@/components/workspace/types";
import {
  INK_CLASS,
  INK_COLORS,
  INK_SWATCH,
  SHAPE_KINDS,
  STICKY_COLORS,
  STICKY_SWATCH,
  STROKE_WIDTHS,
  type InkColor,
  type InkTool,
  type ShapeKind,
  type StickyColor,
} from "@/lib/notebooks/elements";
import {
  ERASER_SIZES,
  INK_SIZES,
  SIZE_RANGE,
  hexToHsv,
  hsvToHex,
  inkHex,
  isHex,
  isInkTool,
  paletteFor,
  type EraserMode,
  type ToolSettings,
} from "@/lib/notebooks/ink";
import { cn } from "@/lib/utils";

export const SHAPES: Record<ShapeKind, { label: string; icon: IconSvgElement }> = {
  rect: { label: "Rectangle", icon: SquareIcon },
  ellipse: { label: "Ellipse", icon: CircleIcon },
  line: { label: "Line", icon: LineIcon },
  arrow: { label: "Arrow", icon: ArrowUpRight01Icon },
};

/** Sticky colours as hex, for the little pad illustration. */
const STICKY_HEX: Record<StickyColor, string> = {
  yellow: "#fde68a",
  pink: "#fbcfe8",
  blue: "#bae6fd",
  green: "#a7f3d0",
  purple: "#ddd6fe",
  orange: "#fed7aa",
};

type PopoverItem = InkTool | "eraser" | "shape" | "sticky";

const TRAY_TOOLS: { id: InkTool | "eraser" | "lasso"; label: string; key: string }[] = [
  { id: "pen", label: "Pen", key: "P" },
  { id: "pencil", label: "Pencil", key: "B" },
  { id: "chalk", label: "Chalk", key: "C" },
  { id: "highlighter", label: "Highlighter", key: "H" },
  { id: "eraser", label: "Eraser", key: "E" },
  { id: "lasso", label: "Lasso select", key: "L" },
];

type TrayProps = {
  tool: WorkspaceTool;
  onToolChange: (tool: WorkspaceTool) => void;
  settings: ToolSettings;
  onSettings: (next: ToolSettings) => void;
  shapeKind: ShapeKind;
  onShapeKind: (kind: ShapeKind) => void;
  ink: InkColor;
  onInk: (color: InkColor) => void;
  stroke: number;
  onStroke: (width: number) => void;
  stickyColor: StickyColor;
  onStickyColor: (color: StickyColor) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** Which edge the tray is docked to; side docks stack it vertically with tool tips facing the page. */
  dock?: TrayDockSide;
  /** Grip handlers for moving the tray between docks. */
  handle?: DockHandleProps;
  className?: string;
};

/** The side of the tray that faces the page: tooltips and popovers open this way. */
const FACING = { bottom: "top", left: "right", right: "left" } as const;

/** Clips the case at its floor (the docked edge) but lets lifted tools overflow toward the page. */
const CASE_CLIP: Record<TrayDockSide, string> = {
  bottom: "inset(-90px -16px 0 -16px round 0 0 14px 14px)",
  left: "inset(-16px -90px -16px 0 round 14px 0 0 14px)",
  right: "inset(-16px 0 -16px -90px round 0 14px 14px 0)",
};

/**
 * The drawing tray: pens, pencil, highlighter, eraser and lasso standing in a
 * case, plus shapes, sticky notes and history. Picking a tool lifts it out of
 * the case; picking it again opens its settings.
 */
export function ToolTray(props: TrayProps) {
  const { tool, onToolChange, settings, onSettings, dock = "bottom", handle } = props;
  const vertical = dock !== "bottom";
  const facing = FACING[dock];
  const [open, setOpen] = useState<PopoverItem | null>(null);
  // What the popover shows; kept after closing so the exit animation has content.
  const [shown, setShown] = useState<PopoverItem>("pen");
  const anchors = useRef(new Map<PopoverItem, HTMLElement>());
  // The custom colour picker, expanded inside an ink tool's popover.
  const [picker, setPicker] = useState(false);
  // Quick colours apply to the active ink tool, or the one used last.
  const [lastInk, setLastInk] = useState<InkTool>("pen");
  if (isInkTool(tool) && tool !== lastInk) setLastInk(tool);
  const target: InkTool = isInkTool(tool) ? tool : lastInk;

  // A popover belongs to the active tool; switching tools (e.g. by keyboard) hides it.
  const popover = open && open === tool ? open : null;

  const press = (id: WorkspaceTool) => {
    if (tool !== id) {
      setOpen(null);
      onToolChange(id);
      return;
    }
    if (id === "lasso") {
      onToolChange("select");
      return;
    }
    const item = id as PopoverItem;
    setShown(item);
    setPicker(false);
    setOpen(open === item ? null : item);
  };

  const setInk = (id: InkTool, patch: Partial<ToolSettings["highlighter"]>) => onSettings({ ...settings, [id]: { ...settings[id], ...patch } });

  const quickColor = (color: string) => {
    setInk(target, { color });
    if (tool !== target) onToolChange(target);
  };

  const openPicker = () => {
    if (tool !== target) onToolChange(target);
    setShown(target);
    setPicker(true);
    setOpen(target);
  };

  const register = (id: PopoverItem, node: HTMLElement | null) => {
    if (node) anchors.current.set(id, node);
    else anchors.current.delete(id);
  };

  const colorFor = (id: InkTool) => settings[id].color;

  return (
    <div
      role="toolbar"
      aria-label="Drawing tools"
      aria-orientation={vertical ? "vertical" : "horizontal"}
      className={cn(
        "pointer-events-auto relative flex gap-0.5 rounded-[22px] border border-black/[0.06] p-1.5 sm:gap-1.5 sm:p-2",
        dock === "bottom" ? "items-end" : dock === "left" ? "flex-col items-start" : "flex-col items-end",
        "bg-linear-to-b from-white to-zinc-100 dark:border-white/[0.08] dark:from-zinc-800 dark:to-zinc-900",
        "shadow-[inset_0_1px_0_rgb(255_255_255/0.9),0_2px_6px_rgb(0_0_0/0.06),0_22px_44px_-14px_rgb(0_0_0/0.32)]",
        "dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.07),0_2px_6px_rgb(0_0_0/0.4),0_22px_44px_-14px_rgb(0_0_0/0.8)]",
        props.className,
      )}
    >
      {handle && <DockGrip vertical={vertical} facing={facing} {...handle} />}

      {/* The case: tools stand in it and are cropped at its floor. */}
      <div
        className={cn(
          "relative flex gap-px rounded-[14px] sm:gap-1",
          vertical ? "w-[46px] flex-col py-1 sm:w-[62px] sm:py-2" : "h-[46px] items-end px-1 sm:h-[62px] sm:px-2",
          "bg-linear-to-b from-zinc-200 to-zinc-300/80 dark:from-zinc-950 dark:to-zinc-900",
          "shadow-[inset_0_2px_6px_rgb(0_0_0/0.22),inset_0_-1px_0_rgb(255_255_255/0.7)] dark:shadow-[inset_0_2px_8px_rgb(0_0_0/0.7),inset_0_-1px_0_rgb(255_255_255/0.05)]",
        )}
        style={{ clipPath: CASE_CLIP[dock] }}
      >
        {TRAY_TOOLS.map((t) => {
          const active = tool === t.id;
          const hasPopover = t.id !== "lasso";
          return (
            <Tooltip key={t.id}>
              <TooltipTrigger
                render={
                  <button
                    ref={(node) => {
                      if (hasPopover) register(t.id as PopoverItem, node);
                    }}
                    type="button"
                    aria-label={t.label}
                    aria-pressed={active}
                    aria-haspopup={hasPopover ? "dialog" : undefined}
                    aria-expanded={hasPopover ? popover === t.id : undefined}
                    onClick={() => press(t.id)}
                    className={cn(
                      "group/tool relative shrink-0 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      vertical ? "h-6 w-full sm:h-10" : "h-full w-6 sm:w-10",
                    )}
                  />
                }
              >
                {/* On a side dock the tool's upright frame is turned so its tip faces the page. */}
                <span
                  className={cn(
                    "absolute",
                    vertical ? cn("top-1/2 left-1/2 h-[46px] w-6 -translate-1/2 sm:h-[62px] sm:w-10", dock === "left" ? "rotate-90" : "-rotate-90") : "inset-0",
                  )}
                >
                  <span
                    className={cn(
                      "absolute bottom-0 left-1/2 block origin-bottom -translate-x-1/2 transition-[translate,rotate,filter] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none",
                      active
                        ? "-translate-y-3.5 -rotate-6 drop-shadow-[0_10px_6px_rgb(0_0_0/0.3)] motion-reduce:rotate-0 sm:-translate-y-5"
                        : "translate-y-1.5 drop-shadow-[0_2px_1.5px_rgb(0_0_0/0.28)] group-hover/tool:translate-y-0 motion-reduce:group-hover/tool:translate-y-1.5",
                    )}
                  >
                    <ToolArt id={t.id} settings={settings} className="h-16 w-auto sm:h-[88px]" />
                  </span>
                </span>
              </TooltipTrigger>
              <TooltipContent side={facing} sideOffset={12}>
                {t.label}
                <Kbd>{t.key}</Kbd>
                {active && hasPopover && <span className="text-background/60">· click for options</span>}
              </TooltipContent>
            </Tooltip>
          );
        })}
        {/* Front lip of the case, in front of the tools' feet. */}
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute from-zinc-300/0 to-zinc-400/50 dark:to-black/60",
            dock === "bottom" && "inset-x-0 bottom-0 h-2.5 rounded-b-[14px] bg-linear-to-b",
            dock === "left" && "inset-y-0 left-0 w-2.5 rounded-l-[14px] bg-linear-to-l",
            dock === "right" && "inset-y-0 right-0 w-2.5 rounded-r-[14px] bg-linear-to-r",
          )}
        />
      </div>

      <QuickColors tool={target} value={settings[target].color} onPick={quickColor} onCustom={openPicker} vertical={vertical} facing={facing} />

      <TrayDivider vertical={vertical} />

      <TileButton
        label={SHAPES[props.shapeKind].label}
        shortcut="S"
        active={tool === "shape"}
        expanded={popover === "shape"}
        anchorRef={(node) => register("shape", node)}
        onClick={() => press("shape")}
        dock={dock}
      >
        <HugeiconsIcon icon={SHAPES[props.shapeKind].icon} size={20} strokeWidth={2} className={INK_CLASS[props.ink]} />
      </TileButton>

      <TileButton
        label="Sticky note"
        shortcut="N"
        active={tool === "sticky"}
        expanded={popover === "sticky"}
        anchorRef={(node) => register("sticky", node)}
        onClick={() => press("sticky")}
        dock={dock}
        tilt
      >
        <StickyPadArt color={STICKY_HEX[props.stickyColor]} />
      </TileButton>

      <TrayDivider vertical={vertical} />

      <div className={cn("flex gap-0.5 self-center", vertical && "flex-col")}>
        <ToolButton icon={Undo02Icon} label="Undo" shortcut="⌘ Z" side={facing} disabled={!props.canUndo} onClick={props.onUndo} className="size-8 rounded-xl sm:size-9" />
        <ToolButton icon={Redo02Icon} label="Redo" shortcut="⇧ ⌘ Z" side={facing} disabled={!props.canRedo} onClick={props.onRedo} className="size-8 rounded-xl sm:size-9" />
      </div>

      <PopoverPrimitive.Root
        open={!!popover}
        onOpenChange={(next, details) => {
          if (next) return;
          // Pressing the tool itself toggles the popover in its click handler instead.
          const target = details.event?.target;
          if (details.reason === "outside-press" && target instanceof Node && anchors.current.get(shown)?.contains(target)) return;
          setOpen(null);
        }}
      >
        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Positioner
            anchor={() => anchors.current.get(shown) ?? null}
            side={facing}
            align="center"
            sideOffset={18}
            collisionPadding={12}
            className="isolate z-50"
          >
            <PopoverPrimitive.Popup
              aria-label={`${POPOVER_TITLE[shown]} options`}
              className={cn(
                "w-[272px] origin-(--transform-origin) rounded-2xl bg-popover p-3 text-sm text-popover-foreground shadow-xl ring-1 ring-foreground/10 outline-hidden",
                "duration-150 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-[side=top]:slide-in-from-bottom-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2",
                "motion-reduce:animate-none motion-reduce:data-closed:animate-none",
              )}
            >
              <p className="mb-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{POPOVER_TITLE[shown]}</p>
              {isInkTool(shown) ? (
                <InkPanel tool={shown} settings={settings} picker={picker} onPicker={setPicker} onChange={(patch) => setInk(shown, patch)} />
              ) : shown === "eraser" ? (
                <EraserPanel value={settings.eraser} onChange={(patch) => onSettings({ ...settings, eraser: { ...settings.eraser, ...patch } })} />
              ) : shown === "shape" ? (
                <ShapePanel {...props} />
              ) : (
                <Section label="Note colour">
                  <SwatchRow>
                    {STICKY_COLORS.map((c) => (
                      <Swatch key={c} label={c} selected={props.stickyColor === c} className={STICKY_SWATCH[c]} onClick={() => props.onStickyColor(c)} />
                    ))}
                  </SwatchRow>
                </Section>
              )}
            </PopoverPrimitive.Popup>
          </PopoverPrimitive.Positioner>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>

      <span className="sr-only" aria-live="polite">
        {isInkTool(tool) ? `${tool}, ${colorName(colorFor(tool))}` : ""}
      </span>
    </div>
  );
}

const POPOVER_TITLE: Record<PopoverItem, string> = {
  pen: "Pen",
  pencil: "Pencil",
  chalk: "Chalk",
  highlighter: "Highlighter",
  eraser: "Eraser",
  shape: "Shapes",
  sticky: "Sticky note",
};

const NAMED_HEX: Record<string, string> = {
  "#facc15": "yellow",
  "#a3e635": "lime",
  "#f472b6": "pink",
  "#38bdf8": "blue",
  "#fb923c": "orange",
  "#a78bfa": "purple",
  "#f87171": "red",
  "#2dd4bf": "teal",
  "#0d9488": "teal",
  "#ea580c": "orange",
  "#db2777": "pink",
  "#2563eb": "blue",
  "#78350f": "brown",
  "#64748b": "grey",
  "#ffffff": "white",
};

const colorName = (c: string) => (c === "ink" ? "black" : isHex(c) ? (NAMED_HEX[c.toLowerCase()] ?? `custom colour ${c}`) : c);

/** A palette entry as a swatch: theme-aware inks use classes, fixed inks a background. */
const swatchProps = (c: string) => (isHex(c) ? { style: { background: c } } : { className: INK_SWATCH[c as InkColor] });

/* -------------------------------------------------------------------------- */
/* Panels                                                                     */
/* -------------------------------------------------------------------------- */

function InkPanel({
  tool,
  settings,
  picker,
  onPicker,
  onChange,
}: {
  tool: InkTool;
  settings: ToolSettings;
  picker: boolean;
  onPicker: (open: boolean) => void;
  onChange: (patch: Partial<ToolSettings["highlighter"]>) => void;
}) {
  const cfg = settings[tool];
  const highlighter = tool === "highlighter";
  const opacity = highlighter ? settings.highlighter.opacity : 1;
  const sizes = INK_SIZES[tool];
  const range = SIZE_RANGE[tool];
  const palette = paletteFor(tool);
  const custom = !palette.includes(cfg.color);
  const hex = inkHex(cfg.color);

  return (
    <div className="flex flex-col gap-3.5">
      <Section label="Colour" value={colorName(cfg.color)}>
        <div role="radiogroup" aria-label="Colour" className="grid grid-cols-7 gap-1.5">
          {palette.map((c) => (
            <Swatch key={c} label={colorName(c)} selected={cfg.color === c} {...swatchProps(c)} onClick={() => onChange({ color: c })} />
          ))}
          <button
            type="button"
            aria-label="Custom colour"
            aria-expanded={picker}
            title="Custom colour"
            onClick={() => onPicker(!picker)}
            className={cn(
              "relative size-7 rounded-full ring-offset-2 ring-offset-popover outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
              custom || picker ? "scale-110 ring-2 ring-foreground/70" : "ring-1 ring-black/10 hover:scale-105 dark:ring-white/15",
            )}
            style={{ background: RAINBOW }}
          >
            <span aria-hidden className="absolute inset-[6px] rounded-full ring-2 ring-popover" style={{ background: custom ? cfg.color : "var(--popover)" }} />
          </button>
        </div>
      </Section>

      {picker && <ColorPicker value={hex} onChange={(color) => onChange({ color })} />}

      <Section label="Size" value={`${cfg.size} px`}>
        <div role="radiogroup" aria-label="Size presets" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${sizes.length}, minmax(0, 1fr))` }}>
          {sizes.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={cfg.size === s}
              aria-label={`${s} pixels`}
              onClick={() => onChange({ size: s })}
              className={cn(
                "flex h-10 items-center justify-center rounded-lg bg-muted/40 outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                cfg.size === s && "bg-muted ring-2 ring-foreground/70",
              )}
            >
              <SizeDot tool={tool} size={s} color={cfg.color} opacity={opacity} />
            </button>
          ))}
        </div>
        <Slider
          aria-label={`${POPOVER_TITLE[tool]} size`}
          min={range.min}
          max={range.max}
          step={range.step}
          value={Math.min(range.max, Math.max(range.min, cfg.size))}
          onValueChange={(v) => onChange({ size: Array.isArray(v) ? v[0] : v })}
          className="py-1.5"
        />
      </Section>

      {highlighter && (
        <Section label="Opacity" value={`${Math.round(opacity * 100)}%`}>
          <Slider
            aria-label="Highlighter opacity"
            min={15}
            max={80}
            step={5}
            value={Math.round(opacity * 100)}
            onValueChange={(v) => onChange({ opacity: (Array.isArray(v) ? v[0] : v) / 100 })}
            className="py-1.5"
          />
        </Section>
      )}

      {/* Live sample on paper (on a board for white chalk and ink). */}
      <div
        className={cn(
          "flex h-16 items-center justify-center overflow-hidden rounded-xl ring-1",
          hex.toLowerCase() === "#ffffff"
            ? "bg-zinc-800 ring-white/10"
            : "bg-white ring-black/[0.06] dark:bg-zinc-900 dark:ring-white/[0.08]",
        )}
      >
        <StrokePreview tool={tool} color={cfg.color} size={Math.min(cfg.size, 34)} opacity={opacity} width={210} height={56} />
      </div>
    </div>
  );
}

const RAINBOW = "conic-gradient(from 90deg, #f43f5e, #f59e0b, #84cc16, #06b6d4, #6366f1, #d946ef, #f43f5e)";

/** A size preset drawn at (capped) real size, in the tool's colour. */
function SizeDot({ tool, size, color, opacity }: { tool: InkTool; size: number; color: string; opacity: number }) {
  const hex = inkHex(color);
  const white = hex.toLowerCase() === "#ffffff";
  if (tool === "highlighter") {
    const h = Math.min(26, 4 + size * 0.34);
    return <span className="block w-3.5 rounded-[2px]" style={{ height: h, background: hex, opacity: Math.max(0.45, opacity) }} />;
  }
  const d = Math.min(26, Math.max(3, tool === "chalk" ? size * 0.9 : size * 1.15));
  return (
    <span
      className={cn("block rounded-full", white && "ring-1 ring-black/25 dark:ring-0")}
      style={{ width: d, height: d, background: hex, opacity: tool === "pen" ? 1 : 0.88 }}
    />
  );
}

/**
 * Saturation/brightness square, hue strip and hex field, plus the system
 * eyedropper where the browser has one.
 */
function ColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const [hsv, setHsv] = useState(() => hexToHsv(value));
  const [seen, setSeen] = useState(value);
  const [draft, setDraft] = useState(value);
  // Follow colours picked elsewhere (swatches), without fighting our own drags.
  if (value !== seen) {
    setSeen(value);
    setDraft(value);
    if (hsvToHex(hsv.h, hsv.s, hsv.v) !== value.toLowerCase()) setHsv(hexToHsv(value));
  }

  const emit = (next: { h: number; s: number; v: number }) => {
    setHsv(next);
    const hex = hsvToHex(next.h, next.s, next.v);
    setSeen(hex);
    setDraft(hex);
    onChange(hex);
  };

  const drag = (e: React.PointerEvent<HTMLDivElement>, apply: (x: number, y: number) => void) => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const at = (ev: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      apply(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)));
    };
    at(e);
    const move = (ev: PointerEvent) => at(ev);
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const keys = (e: React.KeyboardEvent, axis: "sv" | "h") => {
    const step = e.shiftKey ? 0.1 : 0.02;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!d) return;
    e.preventDefault();
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    if (axis === "h") emit({ ...hsv, h: (hsv.h + (d[0] || d[1]) * step * 360 + 360) % 360 });
    else emit({ ...hsv, s: clamp(hsv.s + d[0] * step), v: clamp(hsv.v + d[1] * step) });
  };

  const eyedropper = typeof window !== "undefined" && "EyeDropper" in window;
  const pickFromScreen = async () => {
    try {
      const Dropper = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
      const { sRGBHex } = await new Dropper().open();
      if (isHex(sRGBHex)) {
        setHsv(hexToHsv(sRGBHex));
        onChange(sRGBHex.toLowerCase());
      }
    } catch {
      // Cancelled.
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-muted/40 p-2">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Saturation and brightness"
        aria-valuetext={`saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`}
        aria-valuenow={Math.round(hsv.s * 100)}
        onPointerDown={(e) => drag(e, (x, y) => emit({ ...hsv, s: x, v: 1 - y }))}
        onKeyDown={(e) => keys(e, "sv")}
        className="relative h-28 cursor-crosshair touch-none rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))` }}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute size-3.5 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.3),0_1px_3px_rgb(0_0_0/0.4)]"
          style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hsvToHex(hsv.h, hsv.s, hsv.v) }}
        />
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Hue"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        onPointerDown={(e) => drag(e, (x) => emit({ ...hsv, h: Math.min(359.9, x * 360) }))}
        onKeyDown={(e) => keys(e, "h")}
        className="relative h-3 cursor-pointer touch-none rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        style={{ background: "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)" }}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 size-4 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.3),0_1px_3px_rgb(0_0_0/0.4)]"
          style={{ left: `${(hsv.h / 360) * 100}%`, background: `hsl(${hsv.h} 100% 50%)` }}
        />
      </div>
      <div className="flex items-center gap-1.5">
        <span aria-hidden className="size-7 shrink-0 rounded-md ring-1 ring-black/10 dark:ring-white/15" style={{ background: value }} />
        <label className="flex h-7 min-w-0 flex-1 items-center gap-1 rounded-md bg-background px-2 ring-1 ring-black/10 focus-within:ring-2 focus-within:ring-ring/60 dark:ring-white/15">
          <span className="text-xs text-muted-foreground">#</span>
          <input
            aria-label="Hex colour"
            value={draft.replace(/^#/, "")}
            maxLength={6}
            spellCheck={false}
            onChange={(e) => {
              const next = `#${e.target.value.replace(/[^0-9a-f]/gi, "").slice(0, 6)}`;
              setDraft(next);
              if (isHex(next)) {
                setHsv(hexToHsv(next));
                onChange(next.toLowerCase());
              }
            }}
            onBlur={() => setDraft(value)}
            className="w-full min-w-0 bg-transparent font-mono text-xs uppercase outline-none"
          />
        </label>
        {eyedropper && (
          <button
            type="button"
            onClick={pickFromScreen}
            aria-label="Pick a colour from the screen"
            title="Pick from screen"
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground ring-1 ring-black/10 outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 dark:ring-white/15"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="m14.5 6.5 3 3M4 20l1-4 9.5-9.5 3 3L8 19Z" />
              <path d="m15.5 5.5 1.6-1.6a2.1 2.1 0 0 1 3 3L18.5 8.5" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

function EraserPanel({ value, onChange }: { value: ToolSettings["eraser"]; onChange: (patch: Partial<ToolSettings["eraser"]>) => void }) {
  const modes: { id: EraserMode; label: string; hint: string }[] = [
    { id: "stroke", label: "Stroke", hint: "Removes whole strokes" },
    { id: "pixel", label: "Pixel", hint: "Erases only what it touches" },
  ];
  const range = SIZE_RANGE.eraser;
  return (
    <div className="flex flex-col gap-3.5">
      <div role="radiogroup" aria-label="Eraser mode" className="grid grid-cols-2 gap-1.5">
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={value.mode === m.id}
            onClick={() => onChange({ mode: m.id })}
            className={cn(
              "flex flex-col items-start gap-0.5 rounded-xl border p-2.5 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50",
              value.mode === m.id && "border-foreground/70 bg-muted",
            )}
          >
            <span className="text-sm font-medium">{m.label}</span>
            <span className="text-xs leading-snug text-muted-foreground">{m.hint}</span>
          </button>
        ))}
      </div>
      <Section label="Size" value={`${value.size} px`}>
        <div role="radiogroup" aria-label="Eraser size presets" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${ERASER_SIZES.length}, minmax(0, 1fr))` }}>
          {ERASER_SIZES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={value.size === s}
              aria-label={`${s} pixels`}
              onClick={() => onChange({ size: s })}
              className={cn(
                "flex h-11 items-center justify-center rounded-lg bg-muted/40 outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                value.size === s && "bg-muted ring-2 ring-foreground/70",
              )}
            >
              <span className="rounded-full border-[1.5px] border-foreground/60 bg-background" style={{ width: 5 + s * 0.24, height: 5 + s * 0.24 }} />
            </button>
          ))}
        </div>
        <Slider
          aria-label="Eraser size"
          min={range.min}
          max={range.max}
          step={range.step}
          value={Math.min(range.max, Math.max(range.min, value.size))}
          onValueChange={(v) => onChange({ size: Array.isArray(v) ? v[0] : v })}
          className="py-1.5"
        />
      </Section>
    </div>
  );
}

function ShapePanel({ shapeKind, onShapeKind, ink, onInk, stroke, onStroke }: TrayProps) {
  return (
    <div className="flex flex-col gap-3.5">
      <div role="radiogroup" aria-label="Shape" className="grid grid-cols-4 gap-1">
        {SHAPE_KINDS.map((k) => (
          <Tooltip key={k}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  role="radio"
                  aria-checked={shapeKind === k}
                  aria-label={SHAPES[k].label}
                  onClick={() => onShapeKind(k)}
                  className={cn(
                    "flex h-10 items-center justify-center rounded-lg bg-muted/40 outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                    shapeKind === k && "bg-muted ring-2 ring-foreground/70",
                  )}
                />
              }
            >
              <HugeiconsIcon icon={SHAPES[k].icon} size={20} strokeWidth={1.75} />
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={6}>
              {SHAPES[k].label}
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
      <Section label="Colour · shapes and text">
        <SwatchRow>
          {INK_COLORS.map((c) => (
            <Swatch key={c} label={c} selected={ink === c} className={INK_SWATCH[c]} onClick={() => onInk(c)} />
          ))}
        </SwatchRow>
      </Section>
      <Section label="Line">
        <div role="radiogroup" aria-label="Line width" className="grid grid-cols-3 gap-1">
          {STROKE_WIDTHS.map((w, i) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={stroke === w}
              aria-label={["Fine", "Medium", "Bold"][i]}
              onClick={() => onStroke(w)}
              className={cn(
                "flex h-9 items-center justify-center rounded-lg bg-muted/40 outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                stroke === w && "bg-muted ring-2 ring-foreground/70",
              )}
            >
              <span className={cn("block w-8 rounded-full bg-current", INK_CLASS[ink])} style={{ height: w }} />
            </button>
          ))}
        </div>
      </Section>
    </div>
  );
}

function Section({ label, value, children }: { label: string; value?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium text-muted-foreground">{label}</h3>
        {value && <span className="text-xs font-medium text-muted-foreground tabular-nums">{value}</span>}
      </div>
      {children}
    </section>
  );
}

function SwatchRow({ children }: { children: React.ReactNode }) {
  return (
    <div role="radiogroup" className="flex flex-wrap items-center gap-1.5">
      {children}
    </div>
  );
}

function Swatch({
  label,
  selected,
  className,
  style,
  onClick,
}: {
  label: string;
  selected: boolean;
  className?: string;
  style?: React.CSSProperties;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "size-7 rounded-full ring-offset-2 ring-offset-popover outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
        "shadow-[inset_0_-2px_3px_rgb(0_0_0/0.18),inset_0_1px_1px_rgb(255_255_255/0.4)]",
        className,
        selected ? "scale-110 ring-2 ring-foreground/70" : "ring-1 ring-black/10 hover:scale-105 dark:ring-white/15",
      )}
      style={style}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Tray pieces                                                                */
/* -------------------------------------------------------------------------- */

/** A small grid of colours next to the case, for the active (or last-used) ink tool. Hidden on phones. */
function QuickColors({
  tool,
  value,
  onPick,
  onCustom,
  vertical,
  facing,
}: {
  tool: InkTool;
  value: string;
  onPick: (c: string) => void;
  onCustom: () => void;
  vertical: boolean;
  facing: "top" | "left" | "right";
}) {
  const colors = paletteFor(tool).slice(0, 7);
  const custom = !paletteFor(tool).includes(value);
  return (
    <div role="radiogroup" aria-label={`${POPOVER_TITLE[tool]} colour`} className={cn("hidden gap-1 self-center sm:grid", vertical ? "grid-cols-2 py-0.5" : "grid-cols-4 px-0.5")}>
      {colors.map((c) => (
        <Tooltip key={c}>
          <TooltipTrigger
            render={
              <button
                type="button"
                role="radio"
                aria-checked={value === c}
                aria-label={`${colorName(c)} ${POPOVER_TITLE[tool].toLowerCase()}`}
                onClick={() => onPick(c)}
                {...swatchProps(c)}
                className={cn(
                  "size-[18px] rounded-full outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                  "shadow-[inset_0_-1.5px_2px_rgb(0_0_0/0.2),inset_0_1px_1px_rgb(255_255_255/0.4)]",
                  swatchProps(c).className,
                  value === c
                    ? "scale-110 ring-2 ring-foreground/70 ring-offset-1 ring-offset-zinc-100 dark:ring-offset-zinc-900"
                    : "ring-1 ring-black/10 hover:scale-110 dark:ring-white/15",
                )}
              />
            }
          />
          <TooltipContent side={facing} sideOffset={8}>
            {POPOVER_TITLE[tool]} · {colorName(c)}
          </TooltipContent>
        </Tooltip>
      ))}
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label="Custom colour"
              onClick={onCustom}
              className={cn(
                "relative size-[18px] rounded-full outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                custom ? "scale-110 ring-2 ring-foreground/70 ring-offset-1 ring-offset-zinc-100 dark:ring-offset-zinc-900" : "hover:scale-110",
              )}
              style={{ background: RAINBOW }}
            >
              <span aria-hidden className="absolute inset-[4px] rounded-full ring-1 ring-white/70" style={{ background: custom ? value : "white" }} />
            </button>
          }
        />
        <TooltipContent side={facing} sideOffset={8}>
          Custom colour
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

function TrayDivider({ vertical }: { vertical?: boolean }) {
  return <span aria-hidden className={cn("shrink-0 self-center bg-black/10 dark:bg-white/10", vertical ? "my-px h-px w-8 sm:my-0.5" : "mx-px h-8 w-px sm:mx-0.5")} />;
}

/** The handle for dragging the tray to another edge; arrow keys move it too. */
function DockGrip({ vertical, facing, dragging, onPointerDown, onKeyDown }: DockHandleProps & { vertical: boolean; facing: "top" | "left" | "right" }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label="Move toolbar"
            aria-keyshortcuts="ArrowLeft ArrowRight ArrowDown"
            onPointerDown={onPointerDown}
            onKeyDown={onKeyDown}
            className={cn(
              "flex shrink-0 touch-none items-center justify-center self-center rounded-lg text-muted-foreground/60 outline-none transition-colors",
              "hover:bg-black/[0.04] hover:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:bg-white/[0.06]",
              vertical ? "h-5 w-9" : "h-9 w-5",
              dragging ? "cursor-grabbing" : "cursor-grab",
            )}
          />
        }
      >
        <HugeiconsIcon icon={vertical ? DragDropHorizontalIcon : DragDropVerticalIcon} size={16} strokeWidth={2} />
      </TooltipTrigger>
      {!dragging && (
        <TooltipContent side={facing} sideOffset={10}>
          Drag to move · left, right or bottom
        </TooltipContent>
      )}
    </Tooltip>
  );
}

/** Tiles lift toward the page. */
const LIFT: Record<TrayDockSide, { active: string; hover: string }> = {
  bottom: { active: "-translate-y-1.5", hover: "hover:-translate-y-0.5" },
  left: { active: "translate-x-1.5", hover: "hover:translate-x-0.5" },
  right: { active: "-translate-x-1.5", hover: "hover:-translate-x-0.5" },
};

/** A raised tile for shapes and sticky notes; lifts like the tools when active. */
function TileButton({
  label,
  shortcut,
  active,
  expanded,
  anchorRef,
  onClick,
  dock,
  tilt,
  children,
}: {
  label: string;
  shortcut: string;
  active: boolean;
  expanded: boolean;
  anchorRef: (node: HTMLElement | null) => void;
  onClick: () => void;
  dock: TrayDockSide;
  tilt?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            ref={anchorRef}
            type="button"
            aria-label={label}
            aria-pressed={active}
            aria-haspopup="dialog"
            aria-expanded={expanded}
            onClick={onClick}
            className={cn(
              "flex size-9 shrink-0 items-center justify-center self-center rounded-xl outline-none sm:size-11",
              "border border-black/[0.06] bg-linear-to-b from-white to-zinc-100 dark:border-white/[0.08] dark:from-zinc-700 dark:to-zinc-800",
              "transition-[translate,rotate,box-shadow] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
              active
                ? cn(
                    "shadow-[0_10px_16px_-6px_rgb(0_0_0/0.35),inset_0_1px_0_rgb(255_255_255/0.8)] dark:shadow-[0_10px_16px_-6px_rgb(0_0_0/0.8)]",
                    LIFT[dock].active,
                    tilt && "-rotate-3 motion-reduce:rotate-0",
                  )
                : cn("shadow-[0_1px_2px_rgb(0_0_0/0.12),inset_0_1px_0_rgb(255_255_255/0.8)] dark:shadow-[0_1px_2px_rgb(0_0_0/0.5)] motion-reduce:hover:translate-none", LIFT[dock].hover),
            )}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side={FACING[dock]} sideOffset={10}>
        {label}
        <Kbd>{shortcut}</Kbd>
        {active && <span className="text-background/60">· click for options</span>}
      </TooltipContent>
    </Tooltip>
  );
}

function StickyPadArt({ color }: { color: string }) {
  return (
    <svg aria-hidden viewBox="0 0 28 28" className="size-7">
      <rect x="5" y="6" width="19" height="19" rx="1.5" fill={color} opacity="0.55" />
      <rect x="3.5" y="4.5" width="19" height="19" rx="1.5" fill={color} opacity="0.8" />
      <path d="M2 3.5a1.5 1.5 0 0 1 1.5-1.5h16A1.5 1.5 0 0 1 21 3.5v12L15.5 21H3.5A1.5 1.5 0 0 1 2 19.5Z" fill={color} />
      <path d="M2 3.5a1.5 1.5 0 0 1 1.5-1.5h16A1.5 1.5 0 0 1 21 3.5V6H2Z" fill="#000" opacity="0.06" />
      <path d="M21 15.5 15.5 21v-4a1.5 1.5 0 0 1 1.5-1.5Z" fill="#000" opacity="0.14" />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Tool illustrations                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Each tool drawn as an object on a 24×72 canvas, tip up. Bodies are flat
 * colours with a shared cylinder-shading overlay, so they recolour freely.
 */
function ToolArt({ id, settings, className }: { id: (typeof TRAY_TOOLS)[number]["id"]; settings: ToolSettings; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const shade = `shade-${uid}`;
  const metal = `metal-${uid}`;
  const wood = `wood-${uid}`;
  const defs = (
    <defs>
      <linearGradient id={shade} x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="#000" stopOpacity="0.32" />
        <stop offset="0.22" stopColor="#fff" stopOpacity="0" />
        <stop offset="0.36" stopColor="#fff" stopOpacity="0.5" />
        <stop offset="0.52" stopColor="#fff" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity="0.38" />
      </linearGradient>
      <linearGradient id={metal} x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="#6b7280" />
        <stop offset="0.35" stopColor="#f4f4f5" />
        <stop offset="0.6" stopColor="#c4c4cc" />
        <stop offset="1" stopColor="#52525b" />
      </linearGradient>
      <linearGradient id={wood} x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="#c08a4e" />
        <stop offset="0.4" stopColor="#f3d6a6" />
        <stop offset="1" stopColor="#b47b40" />
      </linearGradient>
    </defs>
  );
  const S = `url(#${shade})`;
  const M = `url(#${metal})`;

  let body: React.ReactNode;
  switch (id) {
    case "pen": {
      const c = inkHex(settings.pen.color);
      body = (
        <>
          <path d="M12 3 9.3 15h5.4Z" fill={M} />
          <path d="M12 1.2 10.9 6.4h2.2Z" fill={c} />
          <rect x="8.5" y="15" width="7" height="14" rx="1.5" fill={c} />
          <path d="M8.5 18.5h7M8.5 21.5h7M8.5 24.5h7" stroke="#000" strokeOpacity="0.22" strokeWidth="0.8" />
          <rect x="7.5" y="28.5" width="9" height="2.6" rx="0.6" fill={M} />
          <rect x="7.5" y="31" width="9" height="44" rx="1.5" fill={c} />
          <rect x="8.5" y="15" width="7" height="14" rx="1.5" fill={S} />
          <rect x="7.5" y="31" width="9" height="44" rx="1.5" fill={S} />
          <rect x="15.2" y="33" width="1.7" height="22" rx="0.85" fill={M} />
        </>
      );
      break;
    }
    case "pencil": {
      const c = inkHex(settings.pencil.color);
      body = (
        <>
          <rect x="7" y="22" width="10" height="54" fill={c} />
          <rect x="7" y="22" width="3.3" height="54" fill="#000" opacity="0.16" />
          <rect x="13.7" y="22" width="3.3" height="54" fill="#000" opacity="0.08" />
          <rect x="7" y="22" width="10" height="54" fill={S} />
          <path d="M12 2 7 23.5q1.25 1.6 2.5 0t2.5 0 2.5 0 2.5 0Z" fill={`url(#${wood})`} />
          <path d="M12 2 10.2 9.6h3.6Z" fill={c} />
          <path d="M12 2 10.2 9.6h3.6Z" fill="#000" opacity="0.25" />
        </>
      );
      break;
    }
    case "chalk": {
      const c = inkHex(settings.chalk.color);
      body = (
        <>
          {/* A worn stick: rounded, crumbly tip and a paper sleeve. */}
          <path d="M6.5 76V11.5Q6.5 6 9 5.2l1.4.9 1.5-1.4 1.6 1.2 1.4-.8Q17.5 6 17.5 11.5V76Z" fill={c} />
          <circle cx="9.6" cy="12" r="0.7" fill="#fff" opacity="0.45" />
          <circle cx="13.8" cy="16.5" r="0.55" fill="#000" opacity="0.12" />
          <circle cx="11" cy="20.5" r="0.5" fill="#fff" opacity="0.35" />
          <rect x="6.5" y="38" width="11" height="38" fill="#f5f5f4" />
          <rect x="6.5" y="41.5" width="11" height="2.2" fill={c} opacity="0.85" />
          <rect x="6.5" y="45.2" width="11" height="0.9" fill={c} opacity="0.6" />
          <rect x="6.5" y="5" width="11" height="71" fill={S} />
        </>
      );
      break;
    }
    case "highlighter": {
      const c = inkHex(settings.highlighter.color);
      const band = Math.min(1, 0.45 + settings.highlighter.opacity);
      body = (
        <>
          <path d="M9 10.5V5l6-3v8.5Z" fill={c} />
          <path d="M7.5 10h9l1 6.5h-11Z" fill={c} />
          <path d="M7.5 10h9l1 6.5h-11Z" fill="#000" opacity="0.22" />
          <rect x="5.5" y="16" width="13" height="60" rx="3.5" fill="#f4f4f5" />
          <rect x="5.5" y="24" width="13" height="22" fill={c} opacity={band} />
          <rect x="5.5" y="16" width="13" height="60" rx="3.5" fill={S} />
        </>
      );
      break;
    }
    case "eraser": {
      // Pink rubber for whole-stroke erasing, white precision rubber for pixel mode.
      const rubber = settings.eraser.mode === "pixel" ? "#f4f4f5" : "#fb9bb0";
      body = (
        <>
          <path d="M6 30V10.5Q6 5 11 4.6l4-.4q3-.2 3 4.3V30Z" fill={rubber} />
          <path d="M6 30V10.5Q6 5 11 4.6l4-.4q3-.2 3 4.3V30Z" fill={S} />
          <rect x="5" y="26" width="14" height="50" rx="1.5" fill="#2563eb" />
          <rect x="5" y="33" width="14" height="5" fill="#fff" opacity="0.9" />
          <rect x="5" y="39.5" width="14" height="1.5" fill="#fff" opacity="0.6" />
          <rect x="5" y="26" width="14" height="50" rx="1.5" fill={S} />
        </>
      );
      break;
    }
    case "lasso":
      body = (
        <>
          <path d="M12 2.5 9.5 14h5Z" fill="#52525b" />
          <rect x="8" y="13.5" width="8" height="62" rx="4" fill="#e4e4e7" />
          <rect x="8" y="13.5" width="8" height="62" rx="4" fill={S} />
          <ellipse cx="12" cy="33" rx="2.4" ry="6" fill="none" stroke="#7c3aed" strokeWidth="1.2" strokeDasharray="1.6 1.3" />
          <path d="M12 39v5" stroke="#7c3aed" strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
      break;
  }

  return (
    <svg aria-hidden viewBox="0 0 24 72" className={className}>
      {defs}
      {body}
    </svg>
  );
}
