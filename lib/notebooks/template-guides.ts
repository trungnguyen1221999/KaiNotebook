import type { PageTemplate } from "@/lib/notebooks/templates";

/**
 * The writing areas ("zones") each page template prints, shared by the agent
 * prompt (server) and the placement engine (client). Geometry is not stored
 * here: the page surface tags each zone with `data-zone` and the client
 * measures it, so the layout lives in one place.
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

const title = (label: string, aliases: string[] = []): ZoneDef => ({
  id: "title",
  label,
  aliases: ["title", ...aliases],
  kind: "field",
  sit: "line",
  purpose: "the page title, one short line",
});
const meta = (id: string, label: string, aliases: string[] = []): ZoneDef => ({
  id,
  label,
  aliases,
  kind: "field",
  sit: "line",
  maxSize: "md",
  purpose: `the ${label.toLowerCase()}, one short line`,
});
const ruled = (id: string, label: string, purpose: string, extra: Partial<ZoneDef> = {}): ZoneDef => ({
  id,
  label,
  kind: "flow",
  sit: "line",
  purpose,
  ...extra,
});

const PAPER = (what: string) =>
  `This page is ${what}. Text is written on the paper's lines, so write notes as a sequence of short paragraphs, "-" bullet lists and "- [ ]" checklists under an optional "#" title and "##" section headings. Avoid wide tables (they cover the lines); prefer lists.`;

export const TEMPLATE_GUIDES: Record<PageTemplate, TemplateGuide> = {
  blank: { zones: [], defaults: [], format: "" },

  lined: {
    zones: [ruled("page", "Page", "the ruled writing area")],
    defaults: ["page"],
    format: PAPER("lined (ruled) paper"),
  },
  grid: {
    zones: [ruled("page", "Page", "the grid writing area")],
    defaults: ["page"],
    format: PAPER("grid paper") + " Tables and diagrams suit this paper well.",
  },
  dotted: {
    zones: [ruled("page", "Page", "the dot-grid writing area")],
    defaults: ["page"],
    format: PAPER("dot-grid (bullet journal) paper") + " Prefer bullets and checklists, bullet-journal style.",
  },

  daily: {
    zones: [
      title("Today", ["day"]),
      meta("date", "Date"),
      {
        id: "schedule",
        label: "Schedule",
        aliases: ["timeline", "agenda", "time blocks"],
        kind: "rows",
        sit: "top",
        keys: "hours",
        maxSize: "sm",
        purpose: "hour rows from 7 am to 9 pm; start each entry with its time",
      },
      { id: "priorities", label: "Top priorities", aliases: ["priorities", "top 3", "focus"], kind: "rows", sit: "row", marker: "number", maxSize: "md", purpose: "exactly 3 numbered rows" },
      { id: "todo", label: "To-do", aliases: ["todo", "to do", "tasks", "checklist"], kind: "rows", sit: "row", marker: "check", maxSize: "md", purpose: "8 checkbox rows" },
      ruled("notes", "Notes", "free notes"),
    ],
    titleZone: "title",
    defaults: ["notes"],
    format: `This page is a daily planner. Shape notes as:
# <day or date>
## Schedule
- 9 am: <block>   (one item per hour, 7 am–9 pm; times without am/pm are read as the nearest daytime hour)
## Top priorities
1. <at most 3>
## To-do
- [ ] <at most 8 short tasks>
## Notes
<anything else, briefly>`,
  },

  weekly: {
    zones: [
      title("Week of", ["week"]),
      meta("focus", "Focus", ["goal", "theme"]),
      {
        id: "days",
        label: "Days",
        kind: "cells",
        sit: "line",
        keys: "weekdays",
        maxSize: "md",
        purpose: "one ruled box per day, Monday to Sunday (slot = the day name)",
      },
      ruled("notes", "Notes", "free notes for the week", { maxSize: "md" }),
    ],
    titleZone: "title",
    defaults: ["notes"],
    format: `This page is a weekly planner with one small ruled box per day. Shape notes as:
# Week of <date>
## Monday
- <2–5 short items>
## Tuesday
…through ## Sunday, then
## Notes
<anything else>
Keep each day to a few short lines; it is a small box.`,
  },

  monthly: {
    zones: [
      title("Month"),
      meta("year", "Year"),
      { id: "days", label: "Days", aliases: ["calendar", "dates", "events"], kind: "cells", sit: "top", keys: "days", maxSize: "sm", purpose: "calendar cells numbered 1–31 (slot = day number); a few words each" },
      ruled("goals", "Goals", "goals for the month"),
    ],
    titleZone: "title",
    defaults: ["goals"],
    format: `This page is a monthly calendar with tiny day cells. Shape notes as:
# <Month>
## Days
- 3: <2–4 words>
- 17: <2–4 words>   (one item per date that has something; start with the day number)
## Goals
- <monthly goals>`,
  },

  "content-plan": {
    zones: [
      title("Content plan"),
      meta("month", "Month"),
      { id: "plan", label: "Plan", aliases: ["content", "ideas", "schedule", "calendar"], kind: "rows", sit: "middle", maxSize: "md", purpose: "16 table rows with columns Idea, Platform, Due, Status" },
    ],
    titleZone: "title",
    defaults: ["plan"],
    format: `This page is a content planner: a printed table with the columns Idea | Platform | Due | Status (16 rows). Put the plan in ONE Markdown table with exactly those four column headers, one row per piece of content, short cell values (Status like "Idea", "Draft", "Scheduled", "Posted").`,
  },

  brainstorm: {
    zones: [
      { id: "main", label: "Main idea", aliases: ["topic", "central idea", "core idea", "title"], kind: "box", sit: "middle", center: true, inverse: true, maxSize: "md", placeholder: true, accepts: ["text"], purpose: "the central bubble: the topic in 1–4 words" },
      { id: "ideas", label: "Ideas", aliases: ["branches", "subtopics", "ideas"], kind: "cells", sit: "middle", keys: "index", center: true, maxSize: "sm", placeholder: true, purpose: "6 bubbles around the centre (slot 1–6); a few words each" },
    ],
    titleZone: "main",
    defaults: ["ideas"],
    format: `This page is a mind map: one central bubble and 6 small bubbles around it. Shape notes as:
# <central topic, 1–4 words>
## Ideas
- <idea, 2–6 words>   (exactly 6 items or fewer)
Any extra detail belongs in the chat, not on the map.`,
  },

  "idea-journal": {
    zones: [
      { id: "ideas", label: "Ideas", aliases: ["idea", "ideas", "sparks"], kind: "cells", sit: "line", keys: "index", maxSize: "md", purpose: "6 ruled idea cards (slot 1–6); a title line plus 1–3 lines each" },
    ],
    defaults: ["ideas"],
    format: `This page is an idea journal of 6 small ruled cards. Shape notes as one "###" heading per idea (its name) followed by one or two short sentences. At most 6 ideas.`,
  },

  "study-notes": {
    zones: [
      title("Topic"),
      meta("date", "Date"),
      ruled("key-points", "Key points", "the main ideas as short bullets", { aliases: ["key ideas", "main points", "summary points", "key terms", "highlights"] }),
      ruled("details", "Details", "explanations, examples and definitions", { aliases: ["notes", "explanation", "examples", "body"] }),
      ruled("recap", "Recap", "2–3 line recap at the bottom", { aliases: ["summary", "review", "takeaways", "conclusion"] }),
    ],
    titleZone: "title",
    defaults: ["key-points", "details"],
    format: `This page is a study-notes sheet with printed sections. Shape notes as:
# <topic>
## Key points
- <4–8 short bullets>
## Details
<short paragraphs or bullets with explanations and examples>
## Recap
<2–3 sentences>`,
  },

  cornell: {
    zones: [
      title("Title", ["topic"]),
      meta("date", "Date"),
      ruled("cues", "Cues", "questions and keywords in the left column, one per line", { maxSize: "sm", aliases: ["questions", "keywords", "cue"] }),
      ruled("notes", "Notes", "the main notes in the right column", { aliases: ["note", "details", "main notes"] }),
      ruled("summary", "Summary", "a short summary across the bottom", { aliases: ["recap", "takeaways", "conclusion"] }),
    ],
    titleZone: "title",
    defaults: ["notes"],
    format: `This page uses the Cornell method. Shape notes as:
# <topic>
## Cues
- <question or keyword per line, 4–8 items>
## Notes
<concise bullets and short paragraphs>
## Summary
<2–3 sentences>`,
  },

  research: {
    zones: [
      title("Research topic", ["topic"]),
      meta("date", "Date"),
      ruled("question", "Question", "the research question, up to 2 lines", { aliases: ["research question", "hypothesis"] }),
      { id: "sources", label: "Sources", aliases: ["references", "sources", "bibliography", "links"], kind: "rows", sit: "row", marker: "number", maxSize: "md", purpose: "5 numbered source rows, one short citation each" },
      ruled("findings", "Findings", "what was found", { aliases: ["results", "notes", "insights", "conclusions"] }),
    ],
    titleZone: "title",
    defaults: ["findings"],
    format: `This page is a research sheet. Shape notes as:
# <topic>
## Question
<one question>
## Sources
1. <short citation, at most 5>
## Findings
- <findings as bullets or short paragraphs>`,
  },

  "project-plan": {
    zones: [
      title("Project"),
      meta("deadline", "Deadline", ["due", "due date"]),
      { id: "milestones", label: "Milestones", aliases: ["phases", "timeline"], kind: "cells", sit: "top", keys: "index", center: true, maxSize: "sm", purpose: "4 milestones along a timeline (slot 1–4), 1–3 words each" },
      { id: "todo", label: "To do", aliases: ["todo", "backlog", "tasks", "to-do"], kind: "cells", sit: "top", keys: "index", maxSize: "sm", purpose: "5 task cards (slot 1–5)" },
      { id: "doing", label: "In progress", aliases: ["doing", "in-progress", "wip", "ongoing"], kind: "cells", sit: "top", keys: "index", maxSize: "sm", purpose: "5 task cards (slot 1–5)" },
      { id: "done", label: "Done", aliases: ["completed", "finished"], kind: "cells", sit: "top", keys: "index", maxSize: "sm", purpose: "5 task cards (slot 1–5)" },
    ],
    titleZone: "title",
    defaults: ["todo", "doing", "done"],
    format: `This page is a project plan with a milestone timeline and a To do / In progress / Done board of small cards. Shape notes as:
# <project>
## Milestones
- <1–3 words, at most 4>
## To do
- <short task, one card each, at most 5>
## In progress
- <…>
## Done
- <…>`,
  },

  "tech-notes": {
    zones: [
      title("Topic"),
      meta("ticket", "Ticket / PR", ["ticket", "pr", "issue"]),
      ruled("context", "Context", "the background, 2–3 lines", { aliases: ["background", "problem", "overview"] }),
      { id: "code", label: "Code", aliases: ["snippet", "example"], kind: "box", sit: "top", placeholder: true, accepts: ["code"], purpose: "the printed code block; one code snippet of at most ~12 lines" },
      ruled("decision", "Decision", "the decision, 2–3 lines", { aliases: ["resolution", "outcome", "conclusion"] }),
      ruled("notes", "Notes", "anything else", { aliases: ["details", "follow-ups", "next steps"] }),
    ],
    titleZone: "title",
    defaults: ["notes"],
    format: `This page is a technical-notes sheet. Shape notes as:
# <topic>
## Context
<2–3 sentences>
## Code
\`\`\`<lang>
<one snippet, at most ~12 lines>
\`\`\`
## Decision
<2–3 sentences>
## Notes
- <anything else>`,
  },
};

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
export function matchHeading(template: PageTemplate, heading: string): { zone: string; slot?: string } | null {
  const guide = TEMPLATE_GUIDES[template];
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

export function zoneDef(template: PageTemplate, id: string | undefined): ZoneDef | undefined {
  return id ? TEMPLATE_GUIDES[template].zones.find((z) => z.id === id) : undefined;
}

/** The template's zones in a compact form for the agent's system prompt. */
export function describeZones(template: PageTemplate): string {
  const guide = TEMPLATE_GUIDES[template];
  if (!guide.zones.length) return "";
  return guide.zones.map((z) => `- ${z.id} ("${z.label}"): ${z.purpose}`).join("\n");
}
