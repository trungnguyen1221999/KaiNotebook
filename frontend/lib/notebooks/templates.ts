/**
 * Page templates a notebook can use as its default for new pages.
 * A notebook stores only the template id.
 */

export const TEMPLATE_CATEGORIES = [
  { id: "basic", label: "Basic" },
  { id: "planners", label: "Planners" },
  { id: "creators", label: "Creators" },
  { id: "learning", label: "Learning" },
  { id: "developers", label: "Developers" },
] as const;

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number]["id"];

/** The keys of the templates the app started with (the backend stores each one as a template of its own, by this key). */
const BUILT_IN_KEYS = [
  "blank",
  "lined",
  "grid",
  "dotted",
  "daily",
  "weekly",
  "monthly",
  "content-plan",
  "brainstorm",
  "idea-journal",
  "study-notes",
  "cornell",
  "research",
  "project-plan",
  "tech-notes",
] as const;

/** One of the templates the app started with. What it is called, how it looks and what it belongs to is data from the backend (see `templateInfo`). */
export type PageTemplate = (typeof BUILT_IN_KEYS)[number];

export const TEMPLATE_KEYS: PageTemplate[] = [...BUILT_IN_KEYS];

export function isTemplate(value: string): value is PageTemplate {
  return (BUILT_IN_KEYS as readonly string[]).includes(value);
}
/* ---------------------- Templates an admin made ---------------------- */

/**
 * A template an admin made is carried as `custom:<id>` wherever a template key goes (a notebook's default, a page's paper), so the code that
 * only deals in keys keeps working. The backend keeps the id apart (and `Blank` as the built-in template, for code that only knows those).
 */
export type CustomTemplateKey = `custom:${string}`;

/** Either a built-in template or an admin-made one. */
export type TemplateKey = PageTemplate | CustomTemplateKey;

const CUSTOM_PREFIX = "custom:";

export const customKey = (id: string): CustomTemplateKey => `${CUSTOM_PREFIX}${id}`;

export const isCustomKey = (value: string): value is CustomTemplateKey => /^custom:[0-9a-f-]{36}$/i.test(value);

export const customIdOf = (key: CustomTemplateKey) => key.slice(CUSTOM_PREFIX.length);

export const isTemplateKey = (value: string): value is TemplateKey => isTemplate(value) || isCustomKey(value);

/** The built-in template for code that only knows those (the AI's page guides, zone placement): an admin-made page counts as blank. */
export const baseTemplate = (key: TemplateKey): PageTemplate => (isCustomKey(key) ? "blank" : key);

/**
 * One part of a template, as the backend sends it. The page draws these in order, first drawn first. A colour is `#rrggbb` (or `#rrggbbaa`),
 * or two of them joined by `|`: the first for the light themes and the second for the dark one.
 */
export type TemplateLayer = {
  kind: "Lines" | "Grid" | "Dots" | "Box" | "Label" | "Ellipse" | "Connector";
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  fill: string | null;
  spacing: number;
  thickness: number;
  radius: number;
  text: string | null;
  fontSize: number;
  bold: boolean;
  align: "Left" | "Center" | "Right";
  opacity: number;
  /** What a person can rename, hide or move this part as; parts with one key go together. */
  key: string | null;
  dashed: boolean;
  /** Degrees. */
  rotation: number;
  /** A label's letter spacing in em, and whether it is capitals or monospaced. */
  tracking: number;
  uppercase: boolean;
  mono: boolean;
  shadow: boolean;
  /** The keys of the parts a connector joins. */
  from: string | null;
  to: string | null;
  /** Whether the keyed part can be dragged somewhere else on the page. */
  movable: boolean;
};

export type TemplateSpec = {
  background: string;
  layers: TemplateLayer[];
  /** Writing areas the AI and the voice writer put text into. */
  zones: TemplateZone[];
  /** The section a "#" title goes to, or null for the first one that suits. */
  titleZone: string | null;
  /** A note to the AI on how to shape notes for this paper, or null for one made from the sections. */
  guidance: string | null;
  /** The sections text goes to when no heading names one, in order; none means every writing area. */
  defaultZones: string[];
};

/** One box of a writing area made of separate boxes. */
export type TemplateSpot = { key: string; x: number; y: number; width: number; height: number; follows: string | null };

/** A printed column of a table made of rows. */
export type TemplateColumn = { key: string; x: number; width: number };

/** A writing area of a template, as the backend sends it (see `TemplateZone` in the domain). */
export type TemplateZone = {
  id: string;
  label: string;
  aliases: string[];
  purpose: string;
  kind: "Flow" | "Field" | "Rows" | "Cells" | "Box" | "Spots";
  sit: "Line" | "Row" | "Top" | "Middle";
  x: number;
  y: number;
  width: number;
  height: number;
  count: number;
  columns: number;
  gap: number;
  rule: number;
  inset: number;
  top: number;
  marker: "None" | "Check" | "Number";
  keys: "Index" | "Hours" | "Weekdays" | "Days";
  firstKey: number;
  maxSize: "Sm" | "Md" | "Lg";
  center: boolean;
  guides: boolean;
  color: string;
  opacity: number;
  accent: string | null;
  inverse: boolean;
  placeholder: boolean;
  accepts: string[];
  tableColumns: TemplateColumn[];
  spots: TemplateSpot[];
};

/** A template an admin made, or one of the templates the app started with (`builtInKey` is its key). */
export type CustomTemplate = {
  id: string;
  name: string;
  description: string;
  category: TemplateCategory;
  emoji: string;
  version: number;
  published: boolean;
  spec: TemplateSpec;
  builtInKey: string | null;
};

/**
 * The templates a screen knows about: each one under its id and, for one of the templates the app started with, also under its key, so a
 * page's template key (`cornell` or `custom:<id>`) finds its template either way (see `templateFor`).
 */
export type CustomTemplates = Record<string, CustomTemplate>;

/** A list of templates as a lookup by id and by key. */
export function indexTemplates(list: Iterable<CustomTemplate>): CustomTemplates {
  const index: CustomTemplates = {};
  for (const t of list) {
    index[t.id] = t;
    if (t.builtInKey) index[t.builtInKey] = t;
  }
  return index;
}

/** The template a page's template key names, if the screen knows it. */
export function templateFor(key: TemplateKey, templates: CustomTemplates): CustomTemplate | undefined {
  return templates[isCustomKey(key) ? customIdOf(key) : key];
}

const prettyKey = (key: string) => key.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

/** What to show for a template: its name, short description, emoji and category. One that isn't known (yet) reads as its key (or "Custom template"). */
export function templateInfo(key: TemplateKey, templates: CustomTemplates): { name: string; description: string; emoji: string; category: TemplateCategory } {
  const template = templateFor(key, templates);
  if (template) return { name: template.name, description: template.description, emoji: template.emoji, category: template.category };
  return { name: isCustomKey(key) ? "Custom template" : prettyKey(key), description: "", emoji: "📄", category: "basic" };
}
