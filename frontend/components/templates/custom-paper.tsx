import { useId } from "react";

import type { TemplateLayer, TemplateSpec } from "@/lib/notebooks/templates";
import { cn } from "@/lib/utils";

/** The page's size in pixels: every part of a template is placed in it. */
export const PAPER_WIDTH = 816;
export const PAPER_HEIGHT = 1056;

/** Whether the paper is dark enough that writing on it should be light. */
export function isDarkPaper(background: string): boolean {
  const n = Number.parseInt(background.slice(1), 16);
  if (!Number.isFinite(n)) return false;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

/** Text colour for what is written on this paper; a custom paper looks the same in the dark theme, so its writing follows the paper and not the theme. */
export const paperTextClass = (spec: TemplateSpec | undefined) =>
  spec && isDarkPaper(spec.background) ? "text-zinc-100 dark:text-zinc-100" : "text-zinc-900 dark:text-zinc-900";

const ANCHOR = { Left: "start", Center: "middle", Right: "end" } as const;

/**
 * Draws an admin-made template: the page colour and its parts, first drawn first. The parts are plain data (never markup), so this is the only
 * place a template becomes SVG, and nothing in it is taken from the data as anything but a number, a colour or text. It fills its parent,
 * whatever its size, so the same drawing serves the page, a page thumbnail and a preview card.
 */
export function CustomPaper({ spec, className }: { spec: TemplateSpec; className?: string }) {
  const id = useId().replace(/:/g, "");

  return (
    <svg viewBox={`0 0 ${PAPER_WIDTH} ${PAPER_HEIGHT}`} aria-hidden className={cn("absolute inset-0 size-full", className)} preserveAspectRatio="xMidYMid slice">
      <rect width={PAPER_WIDTH} height={PAPER_HEIGHT} fill={spec.background} />
      {spec.layers.map((layer, i) => (
        <Layer key={i} layer={layer} id={`${id}-${i}`} />
      ))}
    </svg>
  );
}

function Layer({ layer: l, id }: { layer: TemplateLayer; id: string }) {
  switch (l.kind) {
    case "Lines": {
      const count = Math.floor(l.height / l.spacing);
      return (
        <g opacity={l.opacity}>
          {Array.from({ length: count }, (_, i) => {
            const y = l.y + (i + 1) * l.spacing;
            return <line key={i} x1={l.x} y1={y} x2={l.x + l.width} y2={y} stroke={l.color} strokeWidth={l.thickness} />;
          })}
        </g>
      );
    }
    case "Grid": {
      // One tile, repeated over the region, so a big grid is one element and not hundreds.
      return (
        <g opacity={l.opacity}>
          <defs>
            <pattern id={id} x={l.x} y={l.y} width={l.spacing} height={l.spacing} patternUnits="userSpaceOnUse">
              <path d={`M ${l.spacing} 0 L 0 0 L 0 ${l.spacing}`} fill="none" stroke={l.color} strokeWidth={l.thickness} />
            </pattern>
          </defs>
          <rect x={l.x} y={l.y} width={l.width} height={l.height} fill={`url(#${id})`} />
        </g>
      );
    }
    case "Dots":
      return (
        <g opacity={l.opacity}>
          <defs>
            <pattern id={id} x={l.x} y={l.y} width={l.spacing} height={l.spacing} patternUnits="userSpaceOnUse">
              <circle cx={l.spacing / 2} cy={l.spacing / 2} r={l.thickness / 2} fill={l.color} />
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
          fill={l.fill ?? "none"}
          stroke={l.thickness > 0 ? l.color : "none"}
          strokeWidth={l.thickness}
          opacity={l.opacity}
        />
      );
    }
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
          fill={l.color}
          opacity={l.opacity}
          style={{ fontFamily: "var(--font-sans, system-ui, sans-serif)" }}
        >
          {l.text}
        </text>
      );
    }
  }
}
