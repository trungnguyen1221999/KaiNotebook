import "server-only";

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import type { AgentMode } from "@/lib/agent/protocol";
import { DOODLE_NAMES } from "@/lib/notebooks/doodles";

/**
 * Skills: focused playbooks the notebook agent follows for a kind of work.
 * Each one is added to the system prompt when the request calls for it, so
 * the agent gets detailed guidance exactly when it needs it.
 */

export type AgentSkill = {
  name: string;
  /** One line: what the skill is for. */
  description: string;
  /** Whether the skill applies to this request. */
  applies: (input: { mode: AgentMode; request: string }) => boolean;
  instructions: string;
};

const NOT_DRAWING = /\b(delete|remove|erase|clear|undo|discard)\b/i;
const NOTES_INTENT = /\b(notes?|summar\w*|study|revision|revise|cheat ?sheet|explain|lesson|outline|key points|teach)\b/i;

/**
 * Explicit asks for a picture. The agent only draws when one of these is in the
 * request; everything else (notes, summaries, explanations) is answered in text.
 */
const DRAW_REQUEST =
  /\b(diagrams?|flow ?charts?|mind ?maps?|concept ?maps?|sketch(?:note)?(?:es|s)?|draw|drawings?|visuali[sz]e|visually|illustrat\w*|infographics?|picture of)\b/i;

export const wantsDiagram = (request: string) => DRAW_REQUEST.test(request) && !NOT_DRAWING.test(request);

/** Asks for a whole illustrated page of notes rather than one diagram. */
const SKETCH_REQUEST =
  /\b(sketch ?notes?|visual notes?|doodle notes?|illustrated|infographics?|(?:hand[- ]?drawn|visual|drawn) (?:study )?(?:notes?|summary|summaries|page|sheet|explanation)|notes? (?:with|and) (?:drawings?|diagrams?|illustrations?|pictures?|doodles?))\b/i;

export const wantsSketchnote = (request: string) => SKETCH_REQUEST.test(request) && !NOT_DRAWING.test(request);

/** The subject is a physical thing to picture (its parts, anatomy, structure), not a process or a set of ideas. */
const PHYSICAL_SUBJECT =
  /\b(anatomy|anatomical|parts?\b|organs?|cross[- ]?sections?|labell?ed|label (?:the|its)|structure of|external features|internal features|inside (?:of )?(?:a|an|the)|what (?:does|do) .+ look like|picture of|drawing of|illustration of)\b/i;
const ABSTRACT_SUBJECT = /\b(architecture|system design|workflow|work flow|process|pipeline|roadmap|algorithm|software|api|code|database|plan|strategy|of speech|sentence|essay|story|argument)\b/i;
const PICTURE_WORDS = /\b(diagram|draw|drawing|sketch|picture|illustrat\w*|label\w*|show|visuali[sz]e)\b/i;

export const wantsIllustration = (request: string) =>
  wantsDiagram(request) && PICTURE_WORDS.test(request) && PHYSICAL_SUBJECT.test(request) && !ABSTRACT_SUBJECT.test(request);

/** The user explicitly asked for something drawn. Without this the agent writes text only. */
export const wantsDrawing = (request: string) => wantsDiagram(request) || wantsSketchnote(request);

const VISUAL_DIAGRAMS: AgentSkill = {
  name: "visual-diagrams",
  description: "Draw colorful, self-explanatory hand-drawn diagrams and illustrations with draw_diagram.",
  applies: ({ request }) => wantsDiagram(request),
  instructions: `Goal: a drawing someone understands at a glance, like a great teacher's whiteboard sketch: never a bare grey flowchart.
1. Pick the form that fits the idea (do not default to a flowchart):
   - grid: illustrated overview of parts, types, principles, pros/cons, "the 5 X of Y". Icon cards (shape "none"), or note cards (shape "note"/"rounded") with details.
   - mindmap: one topic with branches; give the centre and each branch an icon.
   - cycle: anything that loops (water cycle, feedback, ideas connecting). Cloud shapes suit ideas and concepts.
   - timeline: history, phases, schedules.
   - flow-down / flow-right: real processes, algorithms, decisions (diamonds with yes/no edge labels), hierarchies and outlines.
   - roadmaps, learning paths and long step lists: flow-right with one edge from each step to the next; it zig-zags across the page in rows by itself. Keep it to ≤10 steps with ≤3 details each; for more, draw one diagram per phase or use draw_sketchnote.
2. Make it colorful with meaning: every node gets a color; nodes in the same group or stage share one. Suggested: sky = inputs/sources, violet = processing/core ideas, emerald = results/good, amber = decisions/energy/warnings, rose = problems/risks/outputs.
3. Shapes carry meaning: note = a taped sticky-paper card for a group of facts, cloud = a thought/concept, ellipse = start/end or a key idea, diamond = decision, none = icon + label only.
4. Let boxes explain themselves: give cards 1–4 "details" (2–4 words each) written inside under the label, e.g. {label: "Topics", details: ["main topics", "sub sections"]}. This is how the drawing carries real content, not just names.
5. Picture each idea with an icon wherever one fits (most grid and mindmap nodes, key flow steps). Icons: ${DOODLE_NAMES.join(", ")}. Give the title an icon too.
6. Labels: 1–5 words. Edge labels name the relationship ("evaporates", "yes", "sends request") when it is not obvious.
7. Always explain inside the notebook: a 1–3 sentence explanation of what the picture shows and 2–5 short points (what each part means, the key takeaway).
8. Write nodes in reading order (first step first) and then their edges, so the drawing builds up naturally while it streams onto the page.
9. Size: a card with an icon and 3 details is tall, so a diagram fits about 9–12 such cards per page. Big topics: split into two or three smaller diagrams (≤14 nodes each), or use draw_sketchnote for a whole illustrated page.
10. Never answer a drawing request with Mermaid, ASCII art or a text-only description: call a drawing tool.`,
};

const SKETCHNOTES: AgentSkill = {
  name: "sketchnote-pages",
  description: "Make colorful hand-drawn, hand-written illustrated note pages (sketchnotes) with draw_sketchnote.",
  applies: ({ request }) => wantsSketchnote(request),
  instructions: `Goal: a page that looks like a student's best hand-made study poster: a decorated title, numbered colorful panels, a little drawing in every panel that SHOWS the idea, short handwritten explanations, sticky-note tips and a closing banner. One draw_sketchnote call builds the whole page.

When to use it: notes, summaries, study guides, revision or cheat sheets, "explain X" for study, overviews of several methods/types/stages/principles, comparisons, and any request for visual, illustrated, hand-drawn or colorful notes. Use draw_diagram instead when the user wants one single diagram.

Plan before you write (silently):
1. Find 3–7 sections: the natural parts of the topic (methods, types, stages, causes, principles, pros and cons, key terms, examples, mistakes to avoid).
2. For each section choose the visual that demonstrates it, the way a teacher would sketch it on the board:
   - parts of something, categories, the "boxing" of ideas → grid of note cards (shape "note" or "rounded") with details inside each.
   - one idea with branches, brainstorming, keywords → mindmap (centre + 4–6 branches, mixed colors and shapes such as ellipse and cloud).
   - loops, ideas connecting, feedback, life cycles → cycle (clouds or ellipses, labeled arrows).
   - hierarchy, outline, structure → flow-down (top idea, then its children).
   - steps or a pipeline → flow-right (≤4 steps) or flow-down.
   - history or phases → timeline.
   - a layout or template (e.g. Cornell: Cues | Notes | Summary) → grid of note cards whose labels name the areas and whose details say what goes there.
   - comparisons, charting, pros/cons, data → table (header + 2–5 rows), with "pros"/"cons" icons nearby.
   - a single fact or definition → no visual; use text + callout.
   At least two thirds of the sections need a visual or a table. Vary the visuals: don't use the same layout in every panel.
3. Colors: give each section its own color and alternate them so neighbouring panels differ (violet, rose, emerald, amber, sky). Inside a visual, use 2–3 colors with meaning.
4. Icons: one per section (top right of the panel) plus icons on most visual nodes; pick the doodle that pictures the idea (brain for memory, lightbulb for ideas, clipboard for outlines, chat for sentences, chart for data, thumbsup/thumbsdown for pros and cons, gear for process, puzzle for problem solving).

Write each section with real teaching content in the notebook:
- heading: 1–4 words.
- visual: 3–8 nodes for a half panel (up to 12 when wide). Labels 1–4 words; details 2–4 words each.
- text: 1–2 sentences in your own words: what it is and why it works.
- points: 2–4 short bullets: how to do it, when to use it, an example.
- callout (optional, about every other section): a tip, memory trick or definition on a sticky note.
- caption: a short "Best for …" or "Remember: …" line.
- wide: true only for a section with a big drawing (mindmap with many branches, a 4–5 column table) or the key section; the notebook widens crowded panels itself.
Order sections the way they should be read. Add a title, a friendly subtitle and a one-line takeaway banner.

Explanation lives in the notes, not in chat: put every definition, example and tip into the sections. Your chat reply after drawing is one short sentence (what you made); never repeat the notes' content there.
Very large topics: make one draw_sketchnote for the overview, then a second one (or draw_diagram) for the details, rather than overloading one page past 7 sections.

Example (shape only — write your own content for the user's topic):
{"title":"Note-Taking Methods for Better Memory","subtitle":"Smart notes. Strong memory.","icon":"brain","sections":[
 {"heading":"The Cornell Method","icon":"brain","color":"violet","visual":{"layout":"grid","nodes":[{"id":"c","label":"Cues","shape":"note","color":"violet","details":["key words","questions"]},{"id":"n","label":"Notes","shape":"note","color":"sky","details":["main ideas","details"]},{"id":"s","label":"Summary","shape":"note","color":"rose","details":["brief recap"]}]},"text":"Split the page into cues, notes and a summary so you can quiz yourself later.","callout":"Cover the notes column and answer the cues aloud.","caption":"Best for lectures & detailed notes"},
 {"heading":"Mind Mapping","icon":"lightbulb","color":"rose","visual":{"layout":"mindmap","nodes":[{"id":"m","label":"Main idea","color":"rose","highlight":true},{"id":"k","label":"Keywords","color":"amber","shape":"ellipse"},{"id":"cn","label":"Concepts","color":"emerald","shape":"cloud"},{"id":"i","label":"Ideas","color":"sky","icon":"lightbulb"}]},"points":["Start with one word in the centre","Branch out with keywords","Link related branches"],"caption":"Best for brainstorming & visual thinkers"},
 {"heading":"Charting Method","icon":"chart","color":"emerald","wide":true,"table":[["Topic","Notes","Pros","Cons"],["…","key notes","advantages","limitations"]],"caption":"One glance, better recall"}],
 "takeaway":"Good notes today, better memory tomorrow."}`,
};

const WRITTEN_NOTES: AgentSkill = {
  name: "handwritten-notes",
  description: "Write notes as neat, hand-written text elements on the page.",
  applies: ({ mode, request }) => mode === "write" && NOTES_INTENT.test(request) && !wantsDrawing(request),
  instructions: `The user did not ask for a drawing, so write the notes as text elements only: no draw_diagram, draw_sketchnote or draw_illustration, and no shapes.
1. Title: one text element, size lg, with a highlight color.
2. Sections: each starts with a text heading (size md) with a highlight marker; vary the marker color from section to section (yellow, blue, pink, green, orange, violet).
3. Under a heading, prefer short bullet lists (3–6 items, a few words each) over paragraphs; give lists a list_color that matches the section's theme. Keep any paragraph to 1–3 sentences.
4. Use a table for comparisons, and code and equation elements for code and maths.
5. Highlights: at most one sticky note for the single most important takeaway or a memory trick.
6. Fonts: leave font out (handwriting is the default).
7. Order: title → section heading → its list or paragraphs → next section. The notebook flows content onto new pages automatically, so never squeeze or skip content to make it fit.`,
};

const ILLUSTRATIONS: AgentSkill = {
  name: "labeled-illustrations",
  description: "Draw a recognizable hand-drawn picture of a real thing with labeled parts using draw_illustration.",
  applies: ({ request }) => wantsIllustration(request),
  instructions: `Use draw_illustration whenever the subject is a physical thing and the user wants its parts, anatomy, structure or look: organs (heart, eye, brain, lungs), cells, plants and flowers, animals and insects, the Earth's layers, volcanoes, the water cycle scene, machines, engines, computers, circuits, buildings, lab apparatus, molecules. A box-and-arrow mind map is the wrong answer for "diagram of heart parts": draw the heart itself and label it.

How to draw it (you are sketching with SVG path data in a 400×400 box, y pointing down):
1. Picture the real object first: its silhouette, proportions and where each part sits (e.g. a heart: tilted to the left, aorta arching over the top, pulmonary trunk in front of it, vena cava entering the right atrium on the viewer's left, ventricles forming the pointed bottom, apex toward the lower right). Draw the standard textbook view (anterior view for organs, cross-section when the inside matters).
2. Draw back to front:
   a. the main body: 1–3 large closed shapes with bold width and a fill tint (0.15–0.3), using C/Q curves for organic outlines — no boxes;
   b. the parts on top: closed shapes for chambers, vessels, petals, layers, each colored by what it is (rose = oxygen-rich, sky = oxygen-poor, emerald = plant tissue, amber = fat, energy or heat, violet = nerves or special structures) with fill 0.2–0.45;
   c. dividing walls, valves, veins and seams as open normal/thin lines;
   d. a little texture: 3–8 thin short hatching or contour lines for depth (muscle fibers, ridges, shading on one side), and small arrows for flow when it helps (e.g. blood direction).
3. Use 15–60 strokes. Round coordinates to whole numbers. Keep each part where it really is; fill most of the box (leave ~20 units margin).
4. Labels: 4–12 parts, each anchored at x,y on/inside the part it names (not on an edge between parts). Add 0–2 tiny function notes per label. Mix sides so leader lines don't cross; the notebook stacks them in columns and draws the leader lines and dots.
5. Add an explanation (how the parts work together) and 2–5 points (e.g. the path blood takes). All teaching content goes into the notebook, not the chat.
6. For a process around a physical thing (blood circulation, photosynthesis in a leaf), still draw the thing and add flow arrows as strokes; use draw_diagram only for abstract processes.

Example of the format (a flower — draw your own subject accurately, not this):
{"title":"Parts of a Flower","icon":"plant","strokes":[
 {"d":"M 200 230 C 196 290 204 330 200 390","color":"emerald","width":"bold"},
 {"d":"M 200 330 C 160 300 120 310 104 340 C 140 352 176 348 200 330 Z","color":"emerald","fill":0.35},
 {"d":"M 200 150 C 150 70 90 110 130 170 C 150 200 185 190 200 150 Z","color":"rose","fill":0.3,"width":"bold"},
 {"d":"M 200 150 C 250 70 310 110 270 170 C 250 200 215 190 200 150 Z","color":"rose","fill":0.3,"width":"bold"},
 {"d":"M 200 150 C 140 160 120 230 175 232 C 195 232 205 190 200 150 Z","color":"rose","fill":0.25},
 {"d":"M 200 150 C 260 160 280 230 225 232 C 205 232 195 190 200 150 Z","color":"rose","fill":0.25},
 {"d":"M 186 160 A 14 14 0 1 0 214 160 A 14 14 0 1 0 186 160 Z","color":"amber","fill":0.5},
 {"d":"M 192 150 L 184 112 M 208 150 L 216 112","color":"violet","width":"thin"},
 {"d":"M 180 108 A 4 4 0 1 0 188 108 A 4 4 0 1 0 180 108 Z M 212 108 A 4 4 0 1 0 220 108 A 4 4 0 1 0 212 108 Z","color":"violet","fill":0.6},
 {"d":"M 186 232 C 190 248 210 248 214 232","color":"emerald","width":"normal"}],
 "labels":[{"text":"Petal","x":140,"y":140,"details":["attracts pollinators"]},{"text":"Anther","x":184,"y":108,"details":["makes pollen"]},{"text":"Stigma","x":200,"y":160},{"text":"Sepal","x":200,"y":240},{"text":"Leaf","x":140,"y":334},{"text":"Stem","x":201,"y":370}],
 "explanation":"Pollen from the anthers reaches the stigma, starting seed formation.","points":["Petals attract insects","Stem carries water up"]}`,
};

/* ------------------------------ Skill files ------------------------------ */

/** Markdown skills in `lib/agent/skills/`, each with `name` and `description` frontmatter. */
const SKILL_DIR = path.join(process.cwd(), "lib", "agent", "skills");

/**
 * How the general skill files map onto this notebook's tools. Skill files are
 * written for any canvas app; this keeps the agent from reaching for tools,
 * colors or output modes the notebook doesn't have.
 */
const FILE_SKILL_ADAPTER = `How to apply this skill in this notebook (these mechanics override the skill wherever they differ):
- Your canvas tools are draw_illustration (a labeled picture of a real thing, drawn from SVG path data — this is how you draw "Sketch" illustrations), draw_sketchnote (a whole illustrated study page), draw_diagram (one diagram of ideas or a process), and in write mode add_element / update_element / create_page. Build the "native editable scene" with these; never output a JSON scene, SVG or image prompt in chat, and there is no image generator.
- Pick by subject: a physical object, organism or place to picture → draw_illustration; several topics/methods to teach → draw_sketchnote; abstract ideas, processes, hierarchies → draw_diagram.
- The notebook lays out and measures everything: it places blocks in free space, wraps text, avoids existing content, keeps the template as background and continues onto new pages. Do not pass coordinates, page sizes or element ids for drawings.
- Palette: use the ink colors violet (lavender), sky (sky blue), rose (coral/pink), amber (butter yellow/peach), emerald (sage/teal) and ink (near-black). Body text stays ink.
- Fonts are handwritten by default (leave font out). Headings get highlighter marks, sticky notes are "callout"/sticky elements, tables are "table" in a sketchnote section, doodles come from the icon list.
- Code and equations go in code and equation elements (write mode) so symbols stay exact.
- Tool results confirm what was added; your chat reply is one short sentence naming what you drew, never a re-explanation of the notes.`;

type FileSkill = { name: string; description: string; body: string };

function loadSkillFiles(): FileSkill[] {
  try {
    return readdirSync(SKILL_DIR)
      .filter((f) => f.endsWith(".md"))
      .sort()
      .flatMap((file) => {
        const text = readFileSync(path.join(SKILL_DIR, file), "utf8");
        const m = /^---\s*\n([\s\S]*?)\n---\s*\n?/.exec(text);
        const meta = m?.[1] ?? "";
        const field = (k: string) => new RegExp(`^${k}:\\s*(.+)$`, "m").exec(meta)?.[1].trim();
        const body = (m ? text.slice(m[0].length) : text).trim();
        if (!body) return [];
        return [{ name: field("name") ?? file.replace(/\.md$/, ""), description: field("description") ?? "", body }];
      });
  } catch (err) {
    console.error("Could not load agent skill files", err);
    return [];
  }
}

/** Explicit drawing requests, where the illustrated-notes skill files apply. */
const NOTES_OR_DRAWING = ({ request }: { request: string }) => wantsDrawing(request);

let fileSkills: AgentSkill[] | null = null;
/** Skill files, read once per server process. */
function skillFiles(): AgentSkill[] {
  fileSkills ??= loadSkillFiles().map((f) => ({
    name: f.name,
    description: f.description,
    applies: NOTES_OR_DRAWING,
    instructions: `${f.body}\n\n${FILE_SKILL_ADAPTER}`,
  }));
  return fileSkills;
}

/** The skill files come first (the general approach), then the tool playbooks that say how to execute it here. */
export const AGENT_SKILLS: AgentSkill[] = [ILLUSTRATIONS, SKETCHNOTES, VISUAL_DIAGRAMS, WRITTEN_NOTES];

/** The skills that apply to this request, as prompt sections. */
export function skillSections(mode: AgentMode, request: string) {
  const active = [...skillFiles(), ...AGENT_SKILLS].filter((s) => s.applies({ mode, request }));
  if (!active.length) return "";
  return active.map((s) => `<skill name="${s.name}" description="${s.description}">\n${s.instructions}\n</skill>`).join("\n\n");
}
