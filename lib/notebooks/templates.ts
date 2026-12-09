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
