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

type TemplateDef = {
  name: string;
  description: string;
  category: TemplateCategory;
  /** Emoji used on the notebook cover badge. */
  emoji: string;
};

export const PAGE_TEMPLATES = {
  // Basic
  blank: { name: "Blank", description: "A clean page with no guides", category: "basic", emoji: "📓" },
  lined: { name: "Lined", description: "Ruled lines for writing", category: "basic", emoji: "📝" },
  grid: { name: "Grid", description: "Squares for sketches and tables", category: "basic", emoji: "📐" },
  dotted: { name: "Dotted", description: "Dot grid for bullet journaling", category: "basic", emoji: "✒️" },

  // Planners
  daily: { name: "Daily planner", description: "Schedule, priorities and to-dos", category: "planners", emoji: "🗓️" },
  weekly: { name: "Weekly planner", description: "Seven days at a glance", category: "planners", emoji: "📅" },
  monthly: { name: "Monthly planner", description: "Calendar grid with goals", category: "planners", emoji: "🗂️" },

  // Creators
  "content-plan": { name: "Content planner", description: "Ideas, platforms and status", category: "creators", emoji: "🎬" },
  brainstorm: { name: "Brainstorm", description: "Mind map around one idea", category: "creators", emoji: "🧠" },
  "idea-journal": { name: "Idea journal", description: "Capture sparks as cards", category: "creators", emoji: "💡" },

  // Learning
  "study-notes": { name: "Study notes", description: "Headings, key points, recap", category: "learning", emoji: "📚" },
  cornell: { name: "Cornell notes", description: "Cues, notes and summary", category: "learning", emoji: "🎓" },
  research: { name: "Research", description: "Question, sources, findings", category: "learning", emoji: "🔬" },

  // Developers
  "project-plan": { name: "Project plan", description: "Milestones and a task board", category: "developers", emoji: "🚀" },
  "tech-notes": { name: "Technical notes", description: "Context, code and decisions", category: "developers", emoji: "💻" },
} as const satisfies Record<string, TemplateDef>;

export type PageTemplate = keyof typeof PAGE_TEMPLATES;

export const TEMPLATE_KEYS = Object.keys(PAGE_TEMPLATES) as PageTemplate[];

export function isTemplate(value: string): value is PageTemplate {
  return Object.hasOwn(PAGE_TEMPLATES, value);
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

/** One part of an admin-made template, as the backend sends it. The page draws these in order, first drawn first. */
export type TemplateLayer = {
  kind: "Lines" | "Grid" | "Dots" | "Box" | "Label";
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
};

export type TemplateSpec = { background: string; layers: TemplateLayer[] };

/** A template an admin made. */
export type CustomTemplate = {
  id: string;
  name: string;
  description: string;
  category: TemplateCategory;
  emoji: string;
  version: number;
  published: boolean;
  spec: TemplateSpec;
};

/** The admin-made templates a screen knows about, by id. */
export type CustomTemplates = Record<string, CustomTemplate>;

/** What to show for a template: its name, short description, emoji and category, whether built-in or admin-made. A custom template that isn't known (yet) reads as "Custom". */
export function templateInfo(key: TemplateKey, customs: CustomTemplates): { name: string; description: string; emoji: string; category: TemplateCategory } {
  if (!isCustomKey(key)) return PAGE_TEMPLATES[key];
  const custom = customs[customIdOf(key)];
  return custom
    ? { name: custom.name, description: custom.description, emoji: custom.emoji, category: custom.category }
    : { name: "Custom template", description: "", emoji: "📄", category: "basic" };
}
