import type { TemplateSpec } from "@/lib/notebooks/templates";

/**
 * Colours of a template. A colour is `#rrggbb` (or `#rrggbbaa`), or two of them joined by `|`: the first for the light themes and the second for
 * the dark one. The pair becomes CSS `light-dark()`, which follows the `color-scheme` of the paper (see `paperClass`).
 */
export const paint = (color: string) => {
  const [light, dark] = color.split("|");
  return dark ? `light-dark(${light}, ${dark})` : light;
};

/** Whether the paper is dark enough that writing on it should be light (a plain colour only; a themed one follows the theme). */
export function isDarkPaper(background: string): boolean {
  const n = Number.parseInt(background.slice(1, 7), 16);
  if (!Number.isFinite(n)) return false;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

/**
 * Classes for a page drawn on a template's paper. A paper with one plain colour looks the same in the light and the dark theme, so what is
 * written on it must follow the paper and not the theme: `paper-light` / `paper-dark` switch the `dark:` variant off or on below it and set the
 * `color-scheme` (see `globals.css`). A paper whose colour is a light and dark pair follows the theme (`paper-themed`).
 */
export function paperClass(spec: TemplateSpec | undefined): string {
  if (!spec) return "paper-light text-zinc-900";
  if (spec.background.includes("|")) return "paper-themed text-zinc-900 dark:text-zinc-100";
  return isDarkPaper(spec.background) ? "paper-dark text-zinc-100" : "paper-light text-zinc-900";
}
