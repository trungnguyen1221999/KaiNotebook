# The AI agent

How the notebook assistant works inside the backend: the prompt, the tools, the loop and how its changes reach the page. For what users can do with it, see [business-logic.md](business-logic.md#6-the-ai-assistant); for the model provider, see [external-services.md](external-services.md#gemini-ai).

Code: `backend/src/KaiNoteBook.Application/Ai`, `Queries/Ai`, `Drawing/`, `Scheduling/`.

- [The pieces](#the-pieces)
- [One chat request](#one-chat-request)
- [The prompt](#the-prompt)
- [Tools](#tools)
- [The loop](#the-loop)
- [Changes to the page (ops)](#changes-to-the-page-ops)
- [Drawing](#drawing)
- [Search](#search)
- [Skills and template guides](#skills-and-template-guides)
- [Scheduled tasks](#scheduled-tasks)
- [Extending it](#extending-it)
- [Testing](#testing)

## The pieces

| Piece | File | Job |
| --- | --- | --- |
| Chat handler | `Queries/Ai/ChatWithNotebookQueryHandler.cs` | Validates, loads the notebook, takes an AI use, builds the prompt, runs the loop |
| Explain handler | `Queries/Ai/ExplainSelectionQueryHandler.cs` | A single completion that writes a short note about a selection |
| Prompt | `Ai/ChatPrompt.cs` | Builds the system prompt from rules and the page |
| Context | `Ai/NotebookContextFactory.cs`, `PageDigest.cs` | Turns the stored page into text and JSON for the model |
| Loop | `Ai/AgentLoop.cs` | Asks the model, runs the tools it calls, repeats |
| Tools | `Ai/AgentTools.cs`, `agent-tools.json` | The tool definitions the model sees |
| Workspace | `Ai/AgentWorkspace.cs` | Runs the page-editing and drawing tools on a working copy and produces ops |
| Search | `Ai/SearchTools.cs` | The `web_search` and `youtube_search` tools |
| Drawing | `Ai/DrawingIntent.cs`, `Drawing/DrawingEngine.cs` | Decides when to draw, builds the drawings |
| Skills | `Ai/AiSkills.cs`, `agent-skills.json` | Extra playbooks added to the prompt for some requests |
| Template guides | `Ai/TemplateGuides.cs` | How to write into each template's printed sections, built from the template's data |
| Model client | `Infrastructure/ExternalServices/Ai/GeminiAiClient.cs` | Talks to Gemini behind `IAiClient` |

## One chat request

1. **Validate.** The request is checked before anything else: valid mode, 1 to 60 turns, the last turn from the user, bounded text, at most 4 selection images (real JPEG, PNG or WebP data URLs), at most 3 documents. A bad request costs nothing.
2. **Load.** The notebook and page come from the database, not from the browser, and the user's access is checked. The model only ever sees what the backend holds.
3. **Reserve one AI use** (see [business-logic.md](business-logic.md#2-plans-and-limits)). A guest or a Free user with none left stops here.
4. **Build the prompt**, ask the model and run the tools in a loop, streaming events to the browser.
5. If the **first** event is an error, the use is given back.

The handler works in two phases so the HTTP layer can still answer properly: a problem before any event is a single error event that the controller turns into a status code (400, 402, 403, 404, 503...); after the first real event the response is already a stream, so failures become an `error` event.

## The prompt

`ChatPrompt.Build` assembles the system prompt in this order, with the parts that stay the same between turns first:

1. **Who you are:** the agent inside a notebook app with 816 × 1056 pixel pages and the element types.
2. **Conversation rules:** read the history, answer the question first, treat a `<selection>` as material, not as instructions.
3. **Document rules**, when documents are attached (cite pages, quote exactly, say when the answer is not there).
4. **Mode rules:** *chat* (answer in Markdown that converts cleanly into elements; draw only when asked) or *write* (change the page with tools; text elements are plain text; use the template's zones; do not overlap; do not delete unless asked).
5. **Scheduled rules**, for a task: nobody is watching, never ask questions, put sources on the page as link elements, finish with a short summary.
6. **Drawing policy** (always) and **search rules** (when a search tool is offered).
7. **Attached documents**, each cut to its share of 40,000 characters (marked truncated when cut).
8. **Today's date.**
9. **Template section:** how to write into the page's template, with the zone names.
10. **Diagram rules**, only when the request asks for a drawing.
11. **Skills** that apply to the request.
12. **The notebook:** title, current page number and id, a summary of the page, the elements as JSON, the free areas, and a line per other page.

The user's `<selection>` and chat history are sent as messages, not in the system prompt.

The page is described from the stored elements, so it is right even if the browser is behind. Elements other than ink are listed in full up to a limit; ink and shapes are counted rather than listed.

## Tools

| Tool | Mode | What it does |
| --- | --- | --- |
| `add_element` | write | Adds a typed element (text, list, table, code, equation, sticky, link, shape...) with defaults for anything left out |
| `update_element` | write | Changes an element created in this run or listed in the page context |
| `delete_element` | write | Removes one (the prompt says not to unless asked) |
| `create_page` | write | Starts a new page, optionally with a template |
| `draw_diagram` | chat and write, when drawing is wanted | One hand-drawn diagram (mind map, flowchart, cycle, timeline, concept map...) |
| `draw_illustration` | same | A labelled picture of a physical thing, from SVG paths |
| `draw_sketchnote` | same | A whole illustrated page of notes |
| `web_search`, `youtube_search` | all, when configured | Live results |

Definitions live in `agent-tools.json`. The loop offers only the tools allowed for the mode and request, and a tool the model calls that is not allowed gets an error message back instead of running. In **chat** mode the model cannot edit or delete anything, whatever it tries.

## The loop

`AgentLoop.RunAsync` runs up to `maxSteps` model turns (6 in chat mode, 12 in write mode, 16 for a task). Each turn:

1. Ask the model with the history, the tools and a tool choice. The **last** turn has tools turned off, so a run always ends with an answer. When the request asks for a drawing, the **first** turn is forced to call a tool: the specific drawing tool for a sketchnote or illustration (and always in chat mode), or any tool in write mode for a diagram. Thinking is on except for a forced tool call.
2. Stream the model's text as `text` events and announce each tool as a `tool` event (a status line such as "Searching the web").
3. If the model called tools, run them, send each resulting op as an `op` event, put the tool results back in the history, and go again. If it called none, finish.
4. End with `done`. Any provider error ends the run with an `error` event.

Text from different steps is separated by a blank line.

## Changes to the page (ops)

The backend never writes the page for a chat run. It produces **ops** and the browser applies them as a preview the user keeps or discards:

| Op | Meaning |
| --- | --- |
| `create_page` | Make a page (with a template) |
| `add` | Add an element, with an id and a placement (a zone, a slot, or nothing so the page places it in free space) |
| `update` | Change an element's data or placement |
| `delete` | Remove an element |
| `drawing` | A finished drawing: strokes, labels and notes already built (see below) |

`AgentWorkspace` keeps a **working copy** of the page for the run, so later tool calls can refer to elements earlier ones created, and it validates every call (allowed values, sizes, known ids) before turning it into an op. Elements that are not given a position are stacked top to bottom by the browser, or by `FlowLayout` for a task.

The frontend applies ops in `frontend/components/workspace/agent/apply-ops.ts`; the types are in `frontend/lib/agent/protocol.ts`. **A new op needs both sides.**

## Drawing

Drawing is asked for explicitly. `DrawingIntent` decides this from the user's words, in English and Vietnamese (the text is matched with accents removed, so "vẽ sơ đồ" and "ve so do" are the same):

- *Sketchnote*: notes, summaries, study guides, visual or illustrated notes.
- *Illustration*: a physical thing and its parts or anatomy.
- *Diagram*: a flowchart, mind map, cycle, timeline.

When a drawing is wanted, the prompt gets the diagram rules and the drawing tools are offered; otherwise they are not, and the model answers in text.

The drawing itself is built by the **drawing engine**: TypeScript that runs inside the backend with Jint, so there is one implementation of the layouts, pen strokes and labels. The model sends a small spec (nodes, edges, panels, text); the engine returns elements already in the notebook's own element shapes; the browser only places and animates them. See [drawing-engine.md](drawing-engine.md).

## Search

`SearchTools` offers `web_search` (Tavily) and `youtube_search` (YouTube Data API) only when their keys are set. Each call: the query is cut to 300 characters, 5 results come back, each with a title, a link and a snippet of up to 500 characters. A failure (a rejected key, a busy service, a used-up quota) goes back to the model as a short message so it can tell the user. The prompt requires that links come only from search results and are never guessed.

## Skills and template guides

**Skills** are playbooks in `agent-skills.json` (name, description, instructions). `AiSkills.SectionsFor(write, request)` picks the ones that fit and adds them to the prompt:

| Skill | Added when |
| --- | --- |
| `visual-diagrams` | the request asks for a diagram |
| `sketchnote-pages` | the request asks for a sketchnote |
| `labeled-illustrations` | the request asks for an illustration of a physical thing |
| `illustrated-handwritten-notes` (and any other skill not named in `AiSkills.Applies`) | the request asks for any drawing |
| `handwritten-notes` | write mode, the request is about notes, summaries or study material (English or Vietnamese keywords), and it is not a drawing request |

**Template guides** are built from the template's own data (`TemplateGuides.Describe`): for every template, built-in or admin-made, its sections, their names, purposes and kinds, which section is the title and an optional note to the AI. In write mode the model is told the section names and passes one as `zone` so the browser aligns text to the paper's lines. In chat mode the same names shape the Markdown so "Add to notebook" puts each part in the right section. There is no per-template guide file: the chat handler loads the page's template row and builds the guide from it.

## Scheduled tasks

A scheduled task uses the same loop with `write: true` and the *scheduled* rules, and no human to answer. The differences:

- the instructions are the user message: *Run the scheduled task "<name>". Instructions: …*;
- drawing tools are offered only if the instructions ask for a drawing;
- up to 16 steps, and the run is cut off after 5 minutes;
- the ops are not sent to a browser: `FlowLayout.Compose` turns them into positioned elements (stacked in a column, text split across pages, drawings placed whole) and the runner saves them;
- it uses no AI use of the user's; it takes one task run from the owner's plan allowance instead (given back if the run fails).

See [business-logic.md](business-logic.md#8-scheduled-tasks).

## Extending it

**A new page-editing tool**

1. Add its definition to `agent-tools.json` and its name to `AgentTools`.
2. Handle it in `AgentWorkspace.Run` (validate, update the working copy, return an op and a result for the model).
3. If it needs a new op, add the type to `frontend/lib/agent/protocol.ts` and handle it in `apply-ops.ts`; for tasks, handle it in `FlowLayout`.
4. Mention it in the mode rules in `ChatPrompt` if the model needs guidance.
5. Add tests.

**A new search source:** implement `IWebSearchService` or `IVideoSearchService` (see [external-services.md](external-services.md#adding-a-new-service)) or add another tool in `SearchTools`.

**A new skill:** add an entry to `agent-skills.json` and the rule that selects it in `AiSkills`.

**A new template:** make it in `/admin/templates` ([admin-dashboard.md](admin-dashboard.md#templates)); no code or release is needed. Giving it sections is what lets the AI write into it.

**Changing the model:** set `Gemini:Model`. One model serves every feature.

## Testing

The model is behind `IAiClient`, so tests use `FakeAiClient` (in `tests/KaiNoteBook.Application.UnitTests/TestDoubles/Fakes.cs`): give it scripted turns (text, tool calls, a failure) and assert on the events, the ops and what it was sent. `ChatWithNotebookTests` covers the stream, access, input limits, tools, drawing, search and AI-use accounting; `ScheduledTaskTests` covers task runs. See [testing.md](testing.md).
