import type { CSSProperties } from "react";

/**
 * Notebook cover presets. A notebook stores only the preset key, so covers
 * stay consistent and can be restyled without touching data.
 *
 * Each cover is a gradient (Tailwind classes) plus an optional pattern overlay.
 */

const W = "rgb(255 255 255 / 0.22)";
const W_SOFT = "rgb(255 255 255 / 0.12)";

const patterns = {
  none: {},
  dots: {
    backgroundImage: `radial-gradient(${W} 1.2px, transparent 1.6px)`,
    backgroundSize: "14px 14px",
  },
  grid: {
    backgroundImage: `linear-gradient(${W_SOFT} 1px, transparent 1px), linear-gradient(90deg, ${W_SOFT} 1px, transparent 1px)`,
    backgroundSize: "18px 18px",
  },
  stripes: {
    backgroundImage: `repeating-linear-gradient(135deg, ${W_SOFT} 0 10px, transparent 10px 22px)`,
  },
  rings: {
    backgroundImage: `repeating-radial-gradient(circle at 110% 110%, transparent 0 14px, ${W_SOFT} 14px 16px)`,
  },
  diamonds: {
    backgroundImage: `linear-gradient(45deg, ${W_SOFT} 25%, transparent 25%, transparent 75%, ${W_SOFT} 75%), linear-gradient(45deg, ${W_SOFT} 25%, transparent 25%, transparent 75%, ${W_SOFT} 75%)`,
    backgroundSize: "24px 24px",
    backgroundPosition: "0 0, 12px 12px",
  },
  orbs: {
    backgroundImage: `radial-gradient(circle at 20% 80%, rgb(255 255 255 / 0.3), transparent 35%), radial-gradient(circle at 85% 30%, rgb(255 255 255 / 0.22), transparent 30%)`,
  },
  waves: {
    backgroundImage: `radial-gradient(ellipse 60% 40% at 50% 100%, ${W} 0 48%, transparent 50%), radial-gradient(ellipse 80% 50% at 0% 100%, ${W_SOFT} 0 48%, transparent 50%)`,
  },
} satisfies Record<string, CSSProperties>;

type Pattern = keyof typeof patterns;

const cover = (label: string, gradient: string, pattern: Pattern = "none") => ({
  label,
  gradient,
  pattern,
});

export const NOTEBOOK_COVERS = {
  indigo: cover("Aurora", "from-indigo-500 via-violet-500 to-fuchsia-500"),
  ocean: cover("Ocean", "from-sky-500 via-cyan-500 to-teal-400", "waves"),
  sunset: cover("Sunset", "from-orange-400 via-rose-500 to-pink-600", "orbs"),
  forest: cover("Forest", "from-emerald-500 via-green-600 to-teal-700", "diamonds"),
  amber: cover("Amber", "from-amber-300 via-orange-400 to-red-400", "dots"),
  midnight: cover("Midnight", "from-slate-700 via-slate-800 to-zinc-950", "grid"),
  lavender: cover("Lavender", "from-violet-300 via-purple-400 to-indigo-500", "rings"),
  rose: cover("Rose", "from-pink-300 via-rose-400 to-red-500", "stripes"),
  mint: cover("Mint", "from-teal-200 via-emerald-400 to-green-500", "dots"),
  cobalt: cover("Cobalt", "from-blue-600 via-indigo-600 to-blue-900", "rings"),
  citrus: cover("Citrus", "from-lime-300 via-yellow-400 to-amber-500", "stripes"),
  berry: cover("Berry", "from-fuchsia-600 via-purple-700 to-indigo-900", "orbs"),
  coral: cover("Coral", "from-rose-300 via-orange-300 to-amber-300", "waves"),
  graphite: cover("Graphite", "from-zinc-500 via-neutral-600 to-stone-800", "diamonds"),
  lagoon: cover("Lagoon", "from-cyan-300 via-sky-500 to-indigo-600", "grid"),
  ember: cover("Ember", "from-red-500 via-red-700 to-stone-900", "dots"),
} as const;

export type NotebookCover = keyof typeof NOTEBOOK_COVERS;

export const COVER_KEYS = Object.keys(NOTEBOOK_COVERS) as NotebookCover[];

export function isCover(value: string): value is NotebookCover {
  return Object.hasOwn(NOTEBOOK_COVERS, value);
}

function preset(key: string) {
  return isCover(key) ? NOTEBOOK_COVERS[key] : NOTEBOOK_COVERS.indigo;
}

/** Gradient classes for a cover (pair with `bg-gradient-to-br`). */
export function coverClass(key: string): string {
  return preset(key).gradient;
}

/** Inline style for the cover's pattern overlay. */
export function coverPatternStyle(key: string): CSSProperties {
  return patterns[preset(key).pattern];
}

/** Custom cover uploads. */
export const COVER_UPLOAD = {
  maxBytes: 5 * 1024 * 1024,
  types: ["image/jpeg", "image/png", "image/webp", "image/avif"] as const,
};

export type CoverUploadType = (typeof COVER_UPLOAD.types)[number];

export function isCoverUploadType(type: string): type is CoverUploadType {
  return (COVER_UPLOAD.types as readonly string[]).includes(type);
}
