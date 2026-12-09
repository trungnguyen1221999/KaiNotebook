"use client";

import { memo, useMemo } from "react";

import type { ElementOf, InkTool } from "@/lib/notebooks/elements";
import { centerline, inkPaint, outline, previewPoints } from "@/lib/notebooks/ink";
import { cn } from "@/lib/utils";

/** Textures for pencil and chalk strokes, defined once per document and shared by every page and thumbnail. */
export const PENCIL_FILTER_ID = "ink-pencil-grain";
export const CHALK_FILTER_ID = "ink-chalk-dust";

export function InkDefs() {
  return (
    <svg data-ink-defs="" aria-hidden width="0" height="0" className="pointer-events-none absolute" focusable="false">
      <defs>
        <filter id={PENCIL_FILTER_ID} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.95" numOctaves="2" seed="7" result="noise" />
          {/* Noise → alpha: graphite catches the paper's tooth unevenly. */}
          <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.1 0 0 0 -0.45" result="grain" />
          <feComposite in="SourceGraphic" in2="grain" operator="in" />
        </filter>
        <filter id={CHALK_FILTER_ID} x="-15%" y="-15%" width="130%" height="130%" colorInterpolationFilters="sRGB">
          {/* Ragged edges: chalk crumbles where it meets the board. */}
          <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="3" result="edge" />
          <feDisplacementMap in="SourceGraphic" in2="edge" scale="3.5" xChannelSelector="R" yChannelSelector="G" result="rough" />
          {/* Dusty fill with small gaps where the stick skipped. */}
          <feTurbulence type="fractalNoise" baseFrequency="0.3 0.75" numOctaves="3" seed="11" result="dust" />
          <feColorMatrix in="dust" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3.2 0 0 0 -0.62" result="holes" />
          <feComposite in="rough" in2="holes" operator="in" />
        </filter>
      </defs>
    </svg>
  );
}

type StrokeProps = { tool: InkTool; size: number; opacity: number; points: number[] };

/** The painted stroke itself, in the points' own coordinates. */
function StrokePaths({ tool, size, opacity, points, hitArea }: StrokeProps & { hitArea?: boolean }) {
  const highlighter = tool === "highlighter";
  const d = useMemo(() => (highlighter ? centerline(points) : outline(points, tool, size)), [highlighter, points, tool, size]);
  const line = useMemo(() => (hitArea && !highlighter ? centerline(points) : null), [hitArea, highlighter, points]);

  if (highlighter) {
    return (
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth={size}
        strokeOpacity={opacity}
        strokeLinecap="square"
        strokeLinejoin="round"
        pointerEvents={hitArea ? "visibleStroke" : "none"}
      />
    );
  }
  return (
    <>
      <path
        d={d}
        fill="currentColor"
        fillOpacity={tool === "pencil" ? 0.9 : tool === "chalk" ? 0.95 : 1}
        filter={tool === "pencil" ? `url(#${PENCIL_FILTER_ID})` : tool === "chalk" ? `url(#${CHALK_FILTER_ID})` : undefined}
        pointerEvents={hitArea ? "visiblePainted" : "none"}
      />
      {/* A wider invisible track keeps fine lines easy to click. */}
      {line && <path d={line} fill="none" stroke="transparent" strokeWidth={Math.max(12, size * 2)} strokeLinecap="round" pointerEvents="stroke" />}
    </>
  );
}

/** A stroke on a page. Its points are stretched to the element box, so resizing scales it. */
export const InkBody = memo(function InkBody({ el, drawIn }: { el: ElementOf<"ink">; drawIn?: { delay: number; duration: number } | null }) {
  const { tool, color, size, opacity, points, vw, vh, fill } = el.data;
  const paint = inkPaint(color);
  const maskId = drawIn ? `ink-draw-${el.id}` : undefined;
  const track = useMemo(() => (drawIn ? centerline(points) : null), [drawIn, points]);
  const tint = typeof fill === "number" && fill > 0 ? Math.min(1, fill) : 0;
  const area = useMemo(() => (tint ? `${centerline(points)}Z` : null), [tint, points]);
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${vw || el.w} ${vh || el.h}`}
      preserveAspectRatio="none"
      className={cn(
        "absolute inset-0 size-full overflow-visible",
        paint.className,
        // Highlighter ink tints what's under it instead of covering it.
        tool === "highlighter" && "mix-blend-multiply dark:mix-blend-screen",
      )}
      style={paint.color ? { color: paint.color } : undefined}
    >
      {maskId && track && drawIn && (
        // Reveals the stroke along its own path, as if it were being drawn now.
        <mask id={maskId} maskUnits="userSpaceOnUse" x={-1000} y={-1000} width={4000} height={4000}>
          <path
            d={track}
            fill="none"
            stroke="white"
            strokeWidth={size * 3 + 8}
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray="1 1"
            strokeDashoffset={1}
            style={{ animation: `ink-draw ${drawIn.duration}ms ease-in-out ${drawIn.delay}ms forwards` }}
          />
        </mask>
      )}
      {area && (
        // The tint washes in once the outline around it is mostly drawn.
        <path
          d={area}
          fill="currentColor"
          fillOpacity={tint}
          stroke="none"
          pointerEvents="none"
          style={drawIn ? { animation: `ink-fill ${Math.round(drawIn.duration * 0.6)}ms ease-out ${Math.round(drawIn.delay + drawIn.duration * 0.6)}ms both` } : undefined}
        />
      )}
      <g mask={maskId ? `url(#${maskId})` : undefined}>
        <StrokePaths tool={tool} size={size} opacity={opacity} points={points} hitArea />
      </g>
    </svg>
  );
});

/** A short sample stroke, for thickness and colour pickers. */
export function StrokePreview({
  tool,
  color,
  size,
  opacity = 1,
  width = 64,
  height = 24,
  className,
}: {
  tool: InkTool;
  color: string;
  size: number;
  opacity?: number;
  width?: number;
  height?: number;
  className?: string;
}) {
  const points = useMemo(() => previewPoints(width, height, tool !== "highlighter"), [width, height, tool]);
  const paint = inkPaint(color);
  return (
    <svg
      aria-hidden
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn("overflow-visible", paint.className, className)}
      style={paint.color ? { color: paint.color } : undefined}
    >
      <StrokePaths tool={tool} size={size} opacity={opacity} points={points} />
    </svg>
  );
}
