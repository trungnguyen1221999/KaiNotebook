import { templateFor, type CustomTemplate, type CustomTemplates, type TemplateKey, type TemplateZone } from "@/lib/notebooks/templates";

/**
 * The writing areas ("zones") of a page template, as the placement engine knows them. A template states them as data (see `TemplateZone`), so
 * where they are is worked out from numbers (`components/workspace/custom-zones.ts`) and what they are is made from the template here.
 *
 * Zone kinds:
 * - `flow`  one writing area; content stacks top to bottom.
 * - `field` a single labelled line (title, date).
 * - `rows`  printed rows; each entry takes the next row (or the row its key names).
 * - `cells` separate boxes (days, cards, bubbles); each entry gets its own box.
 * - `box`   one printed placeholder an element covers (the code block).
 *
 * How text sits in a zone (`sit`):
 * - `line`   baseline rests on the zone's rules.
 * - `row`    each line centred in a fixed-height row.
 * - `top`    top-aligned in the box, no rules.
 * - `middle` centred vertically in the box, no rules.
 */

export type ZoneKind = "flow" | "field" | "rows" | "cells" | "box";
export type ZoneSit = "line" | "row" | "top" | "middle";
/** How an entry's leading text picks a row or cell. */
export type ZoneKeys = "hours" | "weekdays" | "days" | "index";

export type ZoneDef = {
  id: string;
  /** The label printed on the page; Markdown headings are matched against it. */
  label: string;
  aliases?: string[];
  kind: ZoneKind;
  sit: ZoneSit;
  /** What the zone is for, for the agent. */
  purpose: string;
  /** A printed marker at the start of each row. */
  marker?: "check" | "number";
  keys?: ZoneKeys;
  /** Largest text size that fits the zone. */
  maxSize?: "sm" | "md" | "lg";
  /** Centre text horizontally. */
  center?: boolean;
  /** Light text: the zone is printed on a dark or saturated fill. */
  inverse?: boolean;
  /** Placeholder label hidden while an element fills the zone (box and cells). */
  placeholder?: boolean;
  /** Element types a `box` zone holds. */
  accepts?: ("code" | "text")[];
};

export type TemplateGuide = {
  zones: ZoneDef[];
  /** Zone a top-level `#` title goes to. */
  titleZone?: string;
  /** Where content without a matching section goes, in order. */
  defaults: string[];
  /** How the agent should shape notes so they fit this paper. */
  format: string;
};

/** A paper with no printed sections: nothing to write into. */
const PLAIN: TemplateGuide = { zones: [], defaults: [], format: "" };

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[*_`#:]/g, "")
    .replace(/[^a-z0-9/ -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** The weekday a piece of text names (full or 3-letter), if any. */
export function weekdayOf(text: string): string | null {
  const t = norm(text);
  return WEEKDAYS.find((d) => t === d.toLowerCase() || t === d.slice(0, 3).toLowerCase() || t.startsWith(`${d.toLowerCase()} `)) ?? null;
}

/** The zone (and optionally the cell) a Markdown heading names on a template. */
export function matchHeading(template: TemplateKey, heading: string): { zone: string; slot?: string } | null {
  const guide = guideFor(template);
  const h = norm(heading);
  if (!h) return null;
  for (const z of guide.zones) {
    const names = [z.label, z.id, ...(z.aliases ?? [])].map(norm);
    if (names.includes(h)) return { zone: z.id };
  }
  // A cell named directly: "Monday", "Idea 3", "Day 12".
  for (const z of guide.zones) {
    if (z.kind !== "cells") continue;
    if (z.keys === "weekdays") {
      const day = weekdayOf(heading);
      if (day) return { zone: z.id, slot: day };
    }
  }
  // Prefix matches, for headings like "Key points to remember". Only for writing
  // areas: in rows and cards a heading like "Idea A" is an entry, not a section.
  for (const z of guide.zones) {
    if (z.kind !== "flow") continue;
    const names = [z.label, ...(z.aliases ?? [])].map(norm).filter((n) => n.length >= 4);
    if (names.some((n) => h.startsWith(`${n} `))) return { zone: z.id };
  }
  return null;
}

export function zoneDef(template: TemplateKey, id: string | undefined): ZoneDef | undefined {
  return id ? guideFor(template).zones.find((z) => z.id === id) : undefined;
}

/** The template's zones in a compact form for the agent's system prompt. */
export function describeZones(template: TemplateKey): string {
  const guide = guideFor(template);
  if (!guide.zones.length) return "";
  return guide.zones.map((z) => `- ${z.id} ("${z.label}"): ${z.purpose}`).join("\n");
}

/* -------------------------------------------------------------------------- */
/* Admin-made templates                                                       */
/* -------------------------------------------------------------------------- */

const SIZE = { Sm: "sm", Md: "md", Lg: "lg" } as const;

/** The writing area of an admin-made template, as the placement engine knows it. */
function zoneOf(z: TemplateZone): ZoneDef {
  return {
    id: z.id,
    label: z.label,
    aliases: z.aliases,
    // Boxes in places the template names are cells to the placement code.
    kind: (z.kind === "Spots" ? "cells" : z.kind.toLowerCase()) as ZoneKind,
    sit: z.sit.toLowerCase() as ZoneSit,
    purpose: z.purpose,
    ...(z.marker === "Check" ? { marker: "check" as const } : z.marker === "Number" ? { marker: "number" as const } : {}),
    ...(z.keys !== "Index" ? { keys: z.keys.toLowerCase() as ZoneKeys } : {}),
    maxSize: SIZE[z.maxSize],
    ...(z.center ? { center: true } : {}),
    ...(z.inverse ? { inverse: true } : {}),
    ...(z.placeholder ? { placeholder: true } : {}),
    ...(z.kind === "Box" ? { accepts: z.accepts as ("code" | "text")[] } : {}),
  };
}

const customGuides = new WeakMap<CustomTemplate, TemplateGuide>();

/** What the placement engine needs to know about an admin-made template's sections. A template without sections is plain paper. */
export function customGuide(template: CustomTemplate): TemplateGuide {
  const known = customGuides.get(template);
  if (known) return known;
  const { zones, titleZone } = template.spec;
  const guide: TemplateGuide = {
    zones: zones.map(zoneOf),
    titleZone: titleZone ?? (zones.find((z) => z.kind === "Field") ?? zones[0])?.id,
    // Where text goes when no heading names a section; every writing area unless the template says which.
    defaults: template.spec.defaultZones.length ? template.spec.defaultZones : zones.filter((z) => z.kind === "Flow").map((z) => z.id),
    format: "",
  };
  customGuides.set(template, guide);
  return guide;
}

let customTemplates: CustomTemplates = {};

/**
 * Tells the placement code which admin-made templates exist, so a page that uses one can be written into like a built-in. The workspace sets it
 * (the code that places text isn't a React component, so it can't read the context itself).
 */
export function setCustomTemplates(byId: CustomTemplates) {
  customTemplates = byId;
}

/** The template a key names (an admin-made one, or one the app started with), if the screen knows it. */
export function customTemplateFor(key: TemplateKey): CustomTemplate | undefined {
  return templateFor(key, customTemplates);
}

/** The sections of a page's paper. A template that isn't known (or has none) is plain paper. */
export function guideFor(key: TemplateKey): TemplateGuide {
  const template = customTemplateFor(key);
  return template ? customGuide(template) : PLAIN;
}
