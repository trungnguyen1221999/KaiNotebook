"use client";

import { Fragment, useId, useMemo, useState } from "react";

import { paint, paperClass } from "@/components/templates/paper-colors";
import { dragProps, type SlotDrag, type SlotEditor } from "@/components/templates/slot-editing";
import { slotKeyOf, slotsOf } from "@/components/workspace/custom-zones";
import type { PageSlot } from "@/lib/notebooks/elements";
import type { TemplateLayer, TemplateSpec, TemplateZone } from "@/lib/notebooks/templates";
import { cn } from "@/lib/utils";

/** The page's size in pixels: every part of a template is placed in it. */
export const PAPER_WIDTH = 816;
export const PAPER_HEIGHT = 1056;

const ANCHOR = { Left: "start", Center: "middle", Right: "end" } as const;
const FONT = { fontFamily: "var(--font-sans, system-ui, sans-serif)" } as const;
const MONO = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" } as const;
const DASH = "6 6";
const SHADOW = "drop-shadow(0 1px 3px rgb(0 0 0 / 0.12))";
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

type Offset = { x: number; y: number };

/** The named parts of a paper: where each one is (the box all its parts fit in), whether it can be dragged, and which part holds its text. */
type Group = { key: string; x: number; y: number; w: number; h: number; movable: boolean; label: TemplateLayer | null };

function groupsOf(spec: TemplateSpec): Map<string, Group> {
  const groups = new Map<string, Group>();
  for (const l of spec.layers) {
    if (!l.key || l.kind === "Connector") continue;
    const g = groups.get(l.key);
    const right = l.x + l.width;
    const bottom = l.y + l.height;
    if (!g) {
      groups.set(l.key, { key: l.key, x: l.x, y: l.y, w: l.width, h: l.height, movable: l.movable, label: l.kind === "Label" ? l : null });
      continue;
    }
    const x = Math.min(g.x, l.x);
    const y = Math.min(g.y, l.y);
    groups.set(l.key, { ...g, x, y, w: Math.max(g.x + g.w, right) - x, h: Math.max(g.y + g.h, bottom) - y, movable: g.movable || l.movable, label: g.label ?? (l.kind === "Label" ? l : null) });
  }
  return groups;
}

/**
 * Draws a template: the page colour and its parts, first drawn first, then the guides of its writing areas. The parts are plain data (never
 * markup), so this is the only place a template becomes SVG, and nothing in it is taken from the data as anything but a number, a colour or
 * text. It fills its parent, whatever its size, so the same drawing serves the page, a page thumbnail and a preview card.
 *
 * `slots` are a person's changes to the named parts of the page (renamed, hidden, moved). With an `editor`, the named parts can be changed
 * by double-click (rename), the × (remove) and dragging (when the part can move).
 */
export function CustomPaper({
  spec,
  className,
  showZones = false,
  slots,
  editor,
}: {
  spec: TemplateSpec;
  className?: string;
  showZones?: boolean;
  slots?: Record<string, PageSlot>;
  editor?: SlotEditor;
}) {
  const id = useId().replace(/:/g, "");
  const [drag, setDrag] = useState<SlotDrag | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const groups = useMemo(() => groupsOf(spec), [spec]);

  const offsetOf = (key: string): Offset => {
    const s = drag?.key === key ? drag : slots?.[key];
    return { x: s?.x ?? 0, y: s?.y ?? 0 };
  };
  const hidden = (key: string) => !!slots?.[key]?.hidden;
  const centre = (key: string): [number, number] | null => {
    const g = groups.get(key);
    if (!g || hidden(key)) return null;
    const o = offsetOf(key);
    return [g.x + g.w / 2 + o.x, g.y + g.h / 2 + o.y];
  };

  return (
    <>
      <svg viewBox={`0 0 ${PAPER_WIDTH} ${PAPER_HEIGHT}`} aria-hidden className={cn("absolute inset-0 size-full", paperClass(spec), className)} preserveAspectRatio="xMidYMid slice">
        <rect width={PAPER_WIDTH} height={PAPER_HEIGHT} style={{ fill: paint(spec.background) }} />
        {spec.layers.map((layer, i) => {
          if (layer.kind === "Connector") {
            const a = centre(layer.from ?? "");
            const b = centre(layer.to ?? "");
            return a && b ? <Connector key={i} layer={layer} from={a} to={b} /> : null;
          }
          if (layer.key && hidden(layer.key)) return null;
          const o = layer.key ? offsetOf(layer.key) : null;
          const text = layer.key && layer.kind === "Label" ? (slots?.[layer.key]?.label ?? layer.text) : layer.text;
          const shape = <Shape layer={layer} id={`${id}-${i}`} text={layer.key && editing === layer.key ? "" : text} />;
          return o && (o.x || o.y) ? (
            <g key={i} transform={`translate(${o.x} ${o.y})`}>
              {shape}
            </g>
          ) : (
            <Fragment key={i}>{shape}</Fragment>
          );
        })}
        {spec.zones.map((zone) => zone.guides && <ZoneGuides key={zone.id} zone={zone} />)}
        {showZones && spec.zones.map((zone) => <ZoneOutline key={zone.id} zone={zone} />)}
      </svg>

      {editor &&
        [...groups.values()]
          .filter((g) => !hidden(g.key))
          .map((g) => {
            const o = offsetOf(g.key);
            const label = g.label;
            const fallback = label?.text ?? "";
            const current = slots?.[g.key]?.label ?? fallback;
            return (
              <div
                key={g.key}
                data-interactive=""
                onDoubleClick={label ? () => setEditing(g.key) : undefined}
                {...(g.movable ? dragProps(g.key, o, editor, setDrag) : {})}
                style={{ position: "absolute", left: g.x + o.x, top: g.y + o.y, width: g.w, height: g.h }}
                className={cn("group", g.movable && editing !== g.key ? "cursor-grab active:cursor-grabbing" : label && "cursor-text")}
              >
                {label && editing === g.key && (
                  <input
                    autoFocus
                    defaultValue={current}
                    maxLength={80}
                    aria-label="Edit text"
                    onFocus={(e) => e.currentTarget.select()}
                    onBlur={(e) => {
                      setEditing(null);
                      const next = e.currentTarget.value.trim();
                      if (next !== current) editor.rename(g.key, next === fallback ? null : next);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      else if (e.key === "Escape") setEditing(null);
                    }}
                    style={{ position: "absolute", left: label.x - g.x, top: label.y - g.y, width: label.width, height: label.height }}
                    className="border-b border-current bg-transparent text-center text-[11px] font-semibold tracking-[0.14em] text-current uppercase outline-none select-text"
                  />
                )}
                <button
                  type="button"
                  data-interactive=""
                  aria-label="Remove"
                  onClick={() => editor.remove(g.key)}
                  className="absolute -top-2 -right-2 hidden size-5 items-center justify-center rounded-full bg-zinc-900/80 text-[13px] leading-none text-white group-hover:flex hover:bg-zinc-900 dark:bg-white/80 dark:text-zinc-900"
                >
                  ×
                </button>
              </div>
            );
          })}
    </>
  );
}

/** A curve from the middle of one named part to the middle of another, bending away from a straight line. */
function Connector({ layer: l, from: [cx, cy], to: [x, y] }: { layer: TemplateLayer; from: [number, number]; to: [number, number] }) {
  const bend = y < cy ? y + 80 : y > cy ? y - 80 : cy - 60;
  return (
    <path
      d={`M${cx} ${cy} Q ${(cx + x) / 2} ${bend} ${x} ${y}`}
      fill="none"
      strokeWidth={l.thickness}
      strokeDasharray={l.dashed ? DASH : undefined}
      opacity={l.opacity}
      style={{ stroke: paint(l.color) }}
    />
  );
}

function Shape({ layer: l, id, text }: { layer: TemplateLayer; id: string; text: string | null }) {
  const stroke = { stroke: paint(l.color) };
  const turn = l.rotation ? `rotate(${l.rotation} ${l.x + l.width / 2} ${l.y + l.height / 2})` : undefined;

  switch (l.kind) {
    case "Lines": {
      const count = Math.floor(l.height / l.spacing);
      return (
        <g opacity={l.opacity}>
          {Array.from({ length: count }, (_, i) => {
            const y = l.y + (i + 1) * l.spacing;
            return <line key={i} x1={l.x} y1={y} x2={l.x + l.width} y2={y} strokeWidth={l.thickness} style={stroke} />;
          })}
        </g>
      );
    }
    case "Grid":
      // One tile, repeated over the region, so a big grid is one element and not hundreds.
      return (
        <g opacity={l.opacity}>
          <defs>
            <pattern id={id} x={l.x} y={l.y} width={l.spacing} height={l.spacing} patternUnits="userSpaceOnUse">
              <path d={`M ${l.spacing} 0 L 0 0 L 0 ${l.spacing}`} fill="none" strokeWidth={l.thickness} style={stroke} />
            </pattern>
          </defs>
          <rect x={l.x} y={l.y} width={l.width} height={l.height} fill={`url(#${id})`} />
        </g>
      );
    case "Dots":
      return (
        <g opacity={l.opacity}>
          <defs>
            <pattern id={id} x={l.x} y={l.y} width={l.spacing} height={l.spacing} patternUnits="userSpaceOnUse">
              <circle cx={l.spacing / 2} cy={l.spacing / 2} r={l.thickness / 2} style={{ fill: paint(l.color) }} />
            </pattern>
          </defs>
          <rect x={l.x} y={l.y} width={l.width} height={l.height} fill={`url(#${id})`} />
        </g>
      );
    case "Box": {
      // The border is drawn inside the box, so its size is the size the admin sees.
      const inset = l.thickness / 2;
      return (
        <rect
          x={l.x + inset}
          y={l.y + inset}
          width={Math.max(l.width - l.thickness, 0)}
          height={Math.max(l.height - l.thickness, 0)}
          rx={Math.max(l.radius - inset, 0)}
          strokeWidth={l.thickness}
          strokeDasharray={l.dashed ? DASH : undefined}
          opacity={l.opacity}
          transform={turn}
          style={{ fill: l.fill ? paint(l.fill) : "none", stroke: l.thickness > 0 ? paint(l.color) : "none", filter: l.shadow ? SHADOW : undefined }}
        />
      );
    }
    case "Ellipse": {
      const inset = l.thickness / 2;
      return (
        <ellipse
          cx={l.x + l.width / 2}
          cy={l.y + l.height / 2}
          rx={Math.max(l.width / 2 - inset, 0)}
          ry={Math.max(l.height / 2 - inset, 0)}
          strokeWidth={l.thickness}
          strokeDasharray={l.dashed ? DASH : undefined}
          opacity={l.opacity}
          transform={turn}
          style={{ fill: l.fill ? paint(l.fill) : "none", stroke: l.thickness > 0 ? paint(l.color) : "none", filter: l.shadow ? SHADOW : undefined }}
        />
      );
    }
    case "Connector":
      return null;
    default: {
      const x = l.align === "Center" ? l.x + l.width / 2 : l.align === "Right" ? l.x + l.width : l.x;
      return (
        <text
          x={x}
          y={l.y + l.height / 2}
          textAnchor={ANCHOR[l.align]}
          dominantBaseline="central"
          fontSize={l.fontSize}
          fontWeight={l.bold ? 700 : 400}
          opacity={l.opacity}
          transform={turn}
          data-placeholder={l.key ?? undefined}
          style={{ ...(l.mono ? MONO : FONT), fill: paint(l.color), letterSpacing: l.tracking ? `${l.tracking}em` : undefined, textTransform: l.uppercase ? "uppercase" : undefined }}
        >
          {text || "\u00a0"}
        </text>
      );
    }
  }
}

/** What a writing area prints for itself: lines to write on, row dividers and markers, or a border round each cell. */
function ZoneGuides({ zone: z }: { zone: TemplateZone }) {
  const slots = slotsOf(z);
  const line = { strokeWidth: 1, style: { stroke: paint(z.color) } };
  const accent = paint(z.accent ?? z.color);

  if (z.kind === "Flow" || z.kind === "Field") {
    const count = z.kind === "Field" ? 1 : Math.floor(z.height / z.rule);
    return (
      <g opacity={z.opacity}>
        {Array.from({ length: z.sit === "Line" ? count : 0 }, (_, i) => (
          <line key={i} x1={z.x} y1={z.y + (i + 1) * z.rule - 0.5} x2={z.x + z.width} y2={z.y + (i + 1) * z.rule - 0.5} {...line} />
        ))}
      </g>
    );
  }

  if (z.kind === "Rows") {
    return (
      <g opacity={z.opacity}>
        {slots.map((s, i) => (
          <g key={i}>
            <line x1={s.x} y1={s.y + s.h - 0.5} x2={s.x + s.w} y2={s.y + s.h - 0.5} {...line} />
            {z.marker === "Check" && <rect x={s.x + 0.75} y={s.y + s.h / 2 - 7.25} width={14.5} height={14.5} rx={3.5} fill="none" strokeWidth={1.5} style={{ stroke: accent }} />}
            {z.marker === "Number" && (
              <>
                <circle cx={s.x + 10} cy={s.y + s.h / 2} r={10} fillOpacity={0.12} style={{ fill: accent }} />
                <text x={s.x + 10} y={s.y + s.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={600} style={{ ...FONT, fill: accent }}>
                  {i + 1}
                </text>
              </>
            )}
            {z.keys === "Hours" && (
              <text x={s.x + Math.max(z.inset - 16, 24)} y={s.y + 14} textAnchor="end" dominantBaseline="central" fontSize={11} fontWeight={500} style={{ ...FONT, fill: accent }}>
                {hourLabel(Number(s.key))}
              </text>
            )}
          </g>
        ))}
      </g>
    );
  }

  if (z.kind === "Cells") {
    return (
      <g opacity={z.opacity}>
        {slots.map((s, i) => (
          <g key={i}>
            <rect x={s.x + 0.5} y={s.y + 0.5} width={Math.max(s.w - 1, 0)} height={Math.max(s.h - 1, 0)} rx={10} fill="none" {...line} />
            {z.keys === "Weekdays" && (
              <text x={s.x + 16} y={s.y + 24} dominantBaseline="central" fontSize={11} fontWeight={600} style={{ ...FONT, fill: accent, letterSpacing: "0.14em", textTransform: "uppercase" }}>
                {slotKeyOf(z, i)}
              </text>
            )}
            {z.keys === "Days" && (
              <text x={s.x + 8} y={s.y + 16} dominantBaseline="central" fontSize={11} fontWeight={500} style={{ ...FONT, fill: accent }}>
                {slotKeyOf(z, i)}
              </text>
            )}
          </g>
        ))}
      </g>
    );
  }

  return null;
}

/** The editor's view of a writing area: where it is, what it is called, and how it is cut into rows or cells. */
function ZoneOutline({ zone: z }: { zone: TemplateZone }) {
  const cut = z.kind === "Rows" || z.kind === "Cells" || z.kind === "Spots" ? slotsOf(z) : [];
  return (
    <g>
      {cut.map((s, i) => (
        <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} fill="none" stroke="#6366f1" strokeWidth={1} strokeDasharray="3 3" opacity={0.45} />
      ))}
      <rect x={z.x} y={z.y} width={z.width} height={z.height} fill="#6366f1" fillOpacity={0.06} stroke="#6366f1" strokeWidth={2} strokeDasharray="8 5" />
      <text x={z.x + 6} y={z.y + 16} fontSize={14} fontWeight={700} fill="#4338ca" style={FONT}>
        {z.label}
      </text>
    </g>
  );
}
