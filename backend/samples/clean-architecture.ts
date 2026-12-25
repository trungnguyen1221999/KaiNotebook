/**
 * Builds the sample notebook ("Clean Architecture with ASP.NET") that every signed-in user can open, view only.
 *
 * Run it from frontend/ with `npm run build:sample`. It lays the pages out with the app's own helpers (the same drawing code the
 * AI uses for diagrams and sketchnotes, and the same height estimates as the page layout), and writes
 * backend/src/KaiNoteBook.Application/Samples/clean-architecture.json, which the API embeds and stores at start.
 *
 * Everything is deterministic (ids and hand-drawn wobble come from fixed seeds), so running it twice gives the same file.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { estimateHeight } from "@/components/workspace/element-factory";
import { derivedId } from "@/lib/notebooks/ids";
import type { ElementData, ElementType, PageElement } from "@/lib/notebooks/elements";
import { buildDiagram, coerceDiagram, scaleParts } from "../drawing-engine/src/diagram";
import { buildSketchnote, coerceSketchnote } from "../drawing-engine/src/sketchnote";

const NOTEBOOK_ID = "c1ea2a00-5a3b-4c10-9a11-5a3b1e0a0001";
const W = 816;
const H = 1056;
const M = 48;
const CW = W - 2 * M;
/** A table grows past its estimate once its cells wrap, so what follows it keeps this much more room. */
const AFTER_TABLE = 58;

type Template = "Blank" | "Dotted" | "Grid" | "Lined";
type Page = { id: string; template: Template; elements: PageElement[] };

/* -------------------------------- Page builder ------------------------------- */

class PageBuilder {
  readonly id: string;
  readonly elements: PageElement[] = [];
  private z = 1;
  private n = 0;

  constructor(
    readonly key: string,
    readonly template: Template,
  ) {
    this.id = derivedId(NOTEBOOK_ID, `page:${key}`);
  }

  /** Adds an element and returns it. `h` defaults to the layout's own height estimate for auto-height types. */
  add<T extends ElementType>(type: T, x: number, y: number, w: number, data: ElementData[T], h?: number): Extract<PageElement, { type: T }> {
    const height = h ?? estimateHeight({ type, data } as never, w);
    const el = { id: derivedId(this.id, `${type}:${this.n++}`), pageId: this.id, type, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(height), z: this.z++, data } as Extract<PageElement, { type: T }>;
    this.elements.push(el);
    return el;
  }

  /** A line of text. Returns the y just below it. */
  text(x: number, y: number, w: number, text: string, o: Partial<ElementData["text"]> = {}): number {
    const el = this.add("text", x, y, w, { text, color: "ink", size: "md", font: "print", ...o });
    return el.y + el.h;
  }

  /** A page title: big handwriting with a highlighter swipe. */
  title(text: string, mark: ElementData["text"]["mark"] = "yellow", y = 44): number {
    return this.text(M, y, CW, text, { size: "lg", font: "hand", mark });
  }

  /** Adds already-built parts (a diagram, a sketchnote row) at an offset, on this page, on top of what is there. */
  place(parts: PageElement[], dx: number, dy: number) {
    for (const p of parts) {
      this.elements.push({ ...p, id: derivedId(this.id, `part:${this.n++}`), pageId: this.id, x: Math.round(p.x + dx), y: Math.round(p.y + dy), z: this.z++ } as PageElement);
    }
  }

  toJson(): Page {
    return { id: this.id, template: this.template, elements: this.elements };
  }
}

const item = (pageId: string, i: number, text: string, checked?: boolean) => ({ id: derivedId(pageId, `item:${i}:${text.slice(0, 12)}`), text, ...(checked === undefined ? {} : { checked }) });

/** The smallest box around parts, in their own coordinates. */
function extent(parts: PageElement[]) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of parts) {
    x0 = Math.min(x0, p.x, p.x + p.w);
    y0 = Math.min(y0, p.y, p.y + p.h);
    x1 = Math.max(x1, p.x, p.x + p.w);
    y1 = Math.max(y1, p.y, p.y + p.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Puts a built drawing in a box: shrunk if it is too big, then centred. Returns the bottom of what was placed. */
function fit(page: PageBuilder, parts: PageElement[], box: { x: number; y: number; w: number; h: number }): number {
  const e = extent(parts);
  const f = Math.min(1, box.w / e.w, box.h / e.h);
  const scaled = (f < 1 ? scaleParts(parts as never, f) : parts) as PageElement[];
  const s = extent(scaled);
  const dx = box.x + (box.w - s.w) / 2 - s.x;
  const dy = box.y + (box.h - s.h) / 2 - s.y;
  page.place(scaled, dx, dy);
  return box.y + (box.h + s.h) / 2;
}

function diagram(spec: unknown, seed: string, pick = 0): PageElement[] {
  const coerced = coerceDiagram(spec);
  if (!coerced) throw new Error(`The diagram "${seed}" could not be drawn.`);
  const built = buildDiagram(coerced, seed);
  return built.variants[Math.min(pick, built.variants.length - 1)] as PageElement[];
}

/* ----------------------------------- Pages ----------------------------------- */

function overview(): Page {
  const p = new PageBuilder("overview", "Dotted");
  p.text(M, 52, CW, "Clean Architecture with ASP.NET", { size: "lg", font: "hand", mark: "yellow", align: "center" });
  p.text(M, 112, CW, "A hands-on field guide: the layers, the dependency rule, and real code from this very app.", { color: "violet", align: "center" });

  p.add("sticky", 470, 150, 298, { text: "Read-only sample: flip through the 9 pages, zoom, export a PDF. Make your own from the dashboard.", color: "yellow" }, 96);

  fit(
    p,
    diagram(
      {
        layout: "mindmap",
        nodes: [
          { id: "ca", label: "Clean Architecture", highlight: true, icon: "puzzle" },
          { id: "dom", label: "Domain", icon: "brain", color: "emerald", details: ["Entities", "Value objects", "Rules"] },
          { id: "app", label: "Application", icon: "gear", color: "amber", details: ["Use cases", "MediatR", "Interfaces"] },
          { id: "inf", label: "Infrastructure", icon: "database", color: "violet", details: ["EF Core", "Stripe, S3", "Email"] },
          { id: "api", label: "API", icon: "globe", color: "sky", details: ["Controllers", "Auth", "Limits"] },
          { id: "dep", label: "Dependency Rule", icon: "arrow", color: "rose", details: ["Point inward"] },
          { id: "tst", label: "Testing", icon: "checklist", color: "emerald", details: ["Fakes", "No database"] },
        ],
        edges: [
          { from: "ca", to: "dom" },
          { from: "ca", to: "app" },
          { from: "ca", to: "inf" },
          { from: "ca", to: "api" },
          { from: "ca", to: "dep" },
          { from: "ca", to: "tst" },
        ],
      },
      "overview-mindmap",
    ),
    { x: M, y: 232, w: CW, h: 570 },
  );

  const half = (CW - 24) / 2;
  p.add("list", M, 820, half, { style: "number", color: "violet", items: ["Overview", "Why bother?", "The Dependency Rule", "The four projects"].map((t, i) => item(p.id, i, t)) });
  p.add("list", M + half + 24, 820, half, {
    style: "number",
    color: "violet",
    items: ["Domain and Application", "Infrastructure and API", "A request, end to end", "Testing without a database", "Pitfalls and a cheat sheet"].map((t, i) => item(p.id, i + 4, t)),
  });
  p.text(M, 1000, CW, "Made with Kai NoteBook: hand-drawn diagrams, code, equations, tables, notes and more.", { size: "sm", color: "ink", align: "center" });
  return p.toJson();
}

function why(): Page {
  const p = new PageBuilder("why", "Dotted");
  let y = p.title("Why bother with Clean Architecture?", "green");
  y = p.text(M, y + 10, CW, "Most apps start simple and slowly turn into a ball of mud: controllers that talk to the database, business rules hidden in SQL, and tests that need a running server.");

  const w = 224;
  p.add("sticky", M, y + 24, w, { text: "Change the database and you rewrite half the app.", color: "pink" }, 112);
  p.add("sticky", M + w + 24, y + 24, w, { text: "Business rules can't be tested without HTTP and a database.", color: "blue" }, 112);
  p.add("sticky", M + 2 * (w + 24), y + 24, w, { text: "Goal: the rules don't know the framework exists.", color: "green" }, 112);
  y += 24 + 112 + 30;

  p.text(M, y, CW, "N-tier versus Clean", { color: "violet", size: "md", font: "hand", mark: "violet" });
  const table = p.add("table", M, y + 40, CW, {
    rows: [
      ["Concern", "Classic N-tier", "Clean Architecture"],
      ["Dependencies", "UI → business → data → database", "Everything points inward to the domain"],
      ["Switching database", "Ripples through every layer", "Only Infrastructure changes"],
      ["Testing the rules", "Needs the database", "Plain unit tests with fakes"],
      ["Framework upgrade", "Touches business code", "The domain stays untouched"],
    ],
  });
  y = table.y + table.h + AFTER_TABLE;

  p.text(M, y, CW, "What you get", { color: "emerald", font: "hand", mark: "green" });
  const list = p.add("list", M, y + 40, CW, {
    style: "bullet",
    color: "emerald",
    items: [
      item(p.id, 0, "Business rules in one place, free of frameworks"),
      item(p.id, 1, "Cheap swaps of databases, queues and email providers"),
      item(p.id, 2, "Fast tests that need no server"),
      item(p.id, 3, "A clear home for every new feature"),
    ],
  });
  y = list.y + list.h + 24;
  p.add("sticky", M, y, CW, { text: "Not always worth it: a small CRUD app is fine as a plain layered project. Add the structure when the rules get complicated.", color: "orange" }, 84);
  p.text(M, 986, CW, "“Architecture is about intent, not frameworks.”  Robert C. Martin", { color: "amber", font: "serif", align: "center" });
  return p.toJson();
}

function dependencyRule(): Page {
  const p = new PageBuilder("dependency-rule", "Grid");
  p.title("The Dependency Rule", "yellow");

  const cx = W / 2;
  const cy = 450;
  const rings = [
    { r: 316, color: "sky", name: "API", sub: "Controllers · auth · limits" },
    { r: 246, color: "violet", name: "Infrastructure", sub: "EF Core · Stripe · S3 · email" },
    { r: 176, color: "amber", name: "Application", sub: "Use cases · interfaces" },
    { r: 100, color: "emerald", name: "Domain", sub: "" },
  ] as const;
  for (const ring of rings) {
    p.add("shape", cx - ring.r, cy - ring.r, ring.r * 2, { kind: "ellipse", color: ring.color, stroke: 4, fill: true }, ring.r * 2);
  }
  // Labels sit in the top of each ring's band, the Domain in the middle of the core.
  const bands = [316, 246, 176];
  rings.slice(0, 3).forEach((ring, i) => {
    p.text(cx - 170, cy - bands[i] + 14, 340, ring.name, { size: "md", font: "hand", align: "center" });
    p.text(cx - 170, cy - bands[i] + 44, 340, ring.sub, { size: "sm", font: "print", align: "center" });
  });
  p.text(cx - 90, cy - 38, 180, "Domain", { size: "lg", font: "hand", align: "center" });
  p.text(cx - 90, cy + 14, 180, "Entities\nValue objects", { size: "sm", align: "center" });

  // Dependencies point inward.
  p.add("shape", 800, cy + 190, -120, { kind: "arrow", color: "rose", stroke: 4, fill: false }, -60);
  p.add("shape", 800, cy - 210, -120, { kind: "arrow", color: "rose", stroke: 4, fill: false }, 60);
  p.add("sticky", 590, 64, 186, { text: "Arrows are source-code dependencies. They only ever point inward.", color: "orange" }, 110);

  p.add("equation", M, 800, 380, { latex: "I \\;=\\; \\frac{C_e}{C_a + C_e}" });
  p.text(M + 400, 806, 320, "Instability. Ce counts what a module depends on, Ca what depends on it. The domain should be stable: I close to 0.", { size: "sm" });
  p.add("sticky", M, 912, CW, { text: "Rule of thumb: an inner layer never names a type from an outer layer. It declares an interface, and the outer layer implements it (dependency inversion).", color: "green" }, 96);
  return p.toJson();
}

function layers(): Page {
  const p = new PageBuilder("layers", "Dotted");
  let y = p.title("The four projects", "blue");
  const table = p.add("table", M, y + 16, CW, {
    rows: [
      ["Layer", "Responsibility", "Depends on", "In this app"],
      ["Domain", "Entities, value objects, business rules, domain events", "Nothing", "Notebook, Money, Email"],
      ["Application", "Use cases (commands and queries), interfaces, DTOs", "Domain", "Create-notebook use case"],
      ["Infrastructure", "EF Core, Stripe, S3, SendGrid, Gemini adapters", "Application, Domain", "AdminReadStore, SendGrid sender"],
      ["Api", "Controllers, authentication, CORS, rate limiting", "Application, Infrastructure", "NotebooksController"],
    ],
  });
  y = table.y + table.h + AFTER_TABLE;

  p.text(M, y, CW, "On disk", { color: "violet", font: "hand", mark: "violet" });
  const tree = p.add("code", M, y + 40, CW, {
    language: "bash",
    code: [
      "backend/",
      "├─ src/",
      "│  ├─ KaiNoteBook.Domain          no dependencies at all",
      "│  ├─ KaiNoteBook.Application     references Domain",
      "│  ├─ KaiNoteBook.Infrastructure  implements Application's interfaces",
      "│  └─ KaiNoteBook.Api             composition root + controllers",
      "└─ tests/",
      "   └─ KaiNoteBook.Application.UnitTests   fakes, not a database",
    ].join("\n"),
  });
  y = tree.y + tree.h + 28;

  p.add("sticky", M, y, 346, { text: "The .csproj references enforce the rule: Domain has no ProjectReference, so it can't reach outward even by accident.", color: "purple" }, 120);
  p.add("sticky", M + 374, y, 346, { text: "Program.cs is the composition root: the one place that knows every layer and wires each interface to its implementation.", color: "yellow" }, 120);
  return p.toJson();
}

function domainAndApplication(): Page {
  const p = new PageBuilder("domain-application", "Blank");
  let y = p.title("Domain and Application: one use case", "orange");
  p.text(M, y + 8, CW, "The domain protects its own rules. The application coordinates, through interfaces.", { size: "sm", color: "violet" });

  const w = 540;
  y += 52;
  const money = p.add("code", M, y, w, {
    language: "csharp",
    code: [
      "public sealed record Money",
      "{",
      "    public decimal Amount { get; }",
      "    public string Currency { get; }",
      "",
      "    private Money(decimal amount, string currency) =>",
      "        (Amount, Currency) = (amount, currency);",
      "",
      "    public static Money Create(decimal amount, string code)",
      "    {",
      "        if (amount < 0)",
      "            throw new DomainException(\"Negative money.\");",
      "",
      "        return new Money(amount, code.Trim().ToUpper());",
      "    }",
      "}",
    ].join("\n"),
  });
  p.add("sticky", 616, y, 152, { text: "Private constructor + Create(): an invalid Money can never exist.", color: "green", note: { for: [money.id] } });
  y = money.y + money.h + 24;

  const handler = p.add("code", M, y, w, {
    language: "csharp",
    code: [
      "public sealed record CreateNotebookCommand(",
      "    Guid OwnerId, string Title)",
      "    : IRequest<Result<NotebookDto>>;",
      "",
      "public sealed class CreateNotebookCommandHandler",
      "    : IRequestHandler<CreateNotebookCommand,",
      "                      Result<NotebookDto>>",
      "{",
      "    private readonly IRepository<Notebook> _notebooks;",
      "    private readonly IUnitOfWork _unitOfWork;",
      "",
      "    public async Task<Result<NotebookDto>> Handle(",
      "        CreateNotebookCommand request,",
      "        CancellationToken ct)",
      "    {",
      "        var notebook = Notebook.Create(",
      "            request.OwnerId, request.Title);",
      "",
      "        _notebooks.Add(notebook);",
      "        await _unitOfWork.SaveChangesAsync(ct);",
      "",
      "        return Result.Success(NotebookDto.From(notebook));",
      "    }",
      "}",
    ].join("\n"),
  });
  p.add("sticky", 616, y, 152, { text: "The handler only knows interfaces declared in Application. No EF Core, no HTTP.", color: "blue", note: { for: [handler.id] } });
  y = handler.y + handler.h + 20;
  p.add("list", M, y, CW, {
    style: "bullet",
    color: "sky",
    items: [item(p.id, 0, "Commands change state, queries read it. Each is one small class."), item(p.id, 1, "Validation failures come back as a Result, not an exception.")],
  });
  return p.toJson();
}

function infrastructureAndApi(): Page {
  const p = new PageBuilder("infrastructure-api", "Blank");
  let y = p.title("Plugging in the outside world", "blue");
  p.text(M, y + 8, CW, "Application declares a port. Infrastructure supplies the adapter. The API only translates HTTP.", { size: "sm", color: "violet" });
  y += 52;

  const port = p.add("code", M, y, 540, {
    language: "csharp",
    code: [
      "// Application: the port",
      "public interface IEmailSender",
      "{",
      "    Task SendNotebookInviteAsync(",
      "        NotebookInviteEmail email,",
      "        CancellationToken ct = default);",
      "}",
      "",
      "// Infrastructure: the adapter",
      "internal sealed class SendGridEmailSender",
      "    : IEmailSender { /* ... */ }",
    ].join("\n"),
  });
  p.add("sticky", 616, y, 152, { text: "Swap the provider by changing one line of registration.", color: "yellow", note: { for: [port.id] } });
  y = port.y + port.h + 22;

  const wiring = p.add("code", M, y, 540, {
    language: "csharp",
    code: [
      "// Composition root: AddInfrastructure()",
      "services.AddScoped<IUnitOfWork, UnitOfWork>();",
      "services.AddScoped(typeof(IRepository<>),",
      "                   typeof(EfRepository<>));",
      "services.AddScoped<IEmailSender, SendGridEmailSender>();",
    ].join("\n"),
  });
  p.add("sticky", 616, y, 152, { text: "One generic repository serves every aggregate.", color: "purple", note: { for: [wiring.id] } });
  y = wiring.y + wiring.h + 22;

  const controller = p.add("code", M, y, 540, {
    language: "csharp",
    code: [
      "[HttpPost]",
      "public async Task<ActionResult<NotebookDto>> Create(",
      "    CreateNotebookRequest request, CancellationToken ct)",
      "{",
      "    var result = await _sender.Send(",
      "        new CreateNotebookCommand(",
      "            User.GetUserId(), request.Title), ct);",
      "",
      "    return result.IsSuccess",
      "        ? Ok(result.Value)",
      "        : BadRequest(result.Error);",
      "}",
    ].join("\n"),
  });
  p.add("sticky", 616, y, 152, { text: "A thin controller: HTTP in, command out. No rules live here.", color: "orange", note: { for: [controller.id] } });
  return p.toJson();
}

function requestFlow(): Page {
  const p = new PageBuilder("request-flow", "Dotted");
  let y = p.title("A request, end to end", "pink");
  p.text(M, y + 8, CW, "What happens when someone presses “Create notebook”.", { size: "sm", color: "violet" });

  const bottom = fit(
    p,
    diagram(
      {
        layout: "flow-right",
        nodes: [
          { id: "b", label: "Browser", icon: "computer", color: "sky" },
          { id: "c", label: "Controller", icon: "globe", color: "sky" },
          { id: "m", label: "MediatR", icon: "mail", color: "violet" },
          { id: "h", label: "Handler", icon: "gear", color: "amber", details: ["Entity.Create()", "rules checked"] },
          { id: "r", label: "Repository", icon: "key", color: "violet" },
          { id: "db", label: "PostgreSQL", icon: "database", color: "rose" },
        ],
        edges: [
          { from: "b", to: "c", label: "POST" },
          { from: "c", to: "m", label: "command" },
          { from: "m", to: "h" },
          { from: "h", to: "r", label: "Add()" },
          { from: "r", to: "db", label: "SQL" },
        ],
      },
      "request-flow",
    ),
    { x: M, y: y + 50, w: CW, h: 520 },
  );

  y = bottom + 24;
  const steps = p.add("list", M, y, CW, {
    style: "number",
    color: "rose",
    items: [
      "The controller turns the HTTP body into a command.",
      "MediatR finds the one handler for that command.",
      "The handler asks the domain to create the entity; the domain checks its own rules.",
      "The repository stores it; the unit of work saves once, in one transaction.",
      "A Result goes back: success becomes 200, a rule failure becomes 400.",
    ].map((t, i) => item(p.id, i, t)),
  });
  y = steps.y + steps.h + 20;

  const half = (CW - 20) / 2;
  p.add(
    "link",
    M,
    y,
    half,
    {
      url: "https://learn.microsoft.com/dotnet/architecture/modern-web-apps-azure/common-web-application-architectures",
      preview: { url: "https://learn.microsoft.com/dotnet/architecture/modern-web-apps-azure/common-web-application-architectures", kind: "page", title: "Common web application architectures", description: "Microsoft's guide to layered, clean and onion designs for ASP.NET Core.", siteName: "Microsoft Learn" },
    },
    108,
  );
  p.add(
    "link",
    M + half + 20,
    y,
    half,
    {
      url: "https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html",
      preview: { url: "https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html", kind: "page", title: "The Clean Architecture", description: "The original essay by Robert C. Martin (Uncle Bob).", siteName: "Clean Coder Blog" },
    },
    108,
  );
  return p.toJson();
}

function testing(): Page {
  const p = new PageBuilder("testing", "Grid");
  let y = p.title("Testing without a database", "orange");
  const table = p.add("table", M, y + 16, CW, {
    rows: [
      ["Level", "What it proves", "Speed", "Needs"],
      ["Unit", "Domain rules and handlers, with fakes", "milliseconds", "Nothing"],
      ["Integration", "EF mappings and real SQL", "seconds", "PostgreSQL"],
      ["End to end", "Browser → API → database", "slowest", "Everything"],
    ],
  });
  y = table.y + table.h + AFTER_TABLE;

  p.text(M, y, CW, "A handler test, no mocks framework", { color: "violet", font: "hand", mark: "violet" });
  const test = p.add("code", M, y + 40, CW, {
    language: "csharp",
    code: [
      "[Fact]",
      "public async Task A_title_is_required()",
      "{",
      "    var notebooks = new FakeRepository<Notebook>();",
      "    var handler = new CreateNotebookCommandHandler(",
      "        notebooks, new FakeUnitOfWork());",
      "",
      "    var result = await handler.Handle(",
      "        new(Guid.NewGuid(), \"  \"), CancellationToken.None);",
      "",
      "    Assert.True(result.IsFailure);",
      "    Assert.Empty(notebooks.Items);   // nothing was saved",
      "}",
    ].join("\n"),
  });
  y = test.y + test.h + 28;

  const list = p.add("list", M, y, 400, {
    style: "check",
    color: "emerald",
    items: [
      item(p.id, 0, "Domain rules: tested without mocks", true),
      item(p.id, 1, "Handlers: tested with fakes", true),
      item(p.id, 2, "Controllers: status-code mapping", false),
      item(p.id, 3, "EF mappings: integration tests", false),
    ],
  });
  p.add("sticky", M + 440, y, 280, { text: "This app has 350 unit tests that run in about 20 seconds, with no database and no network.", color: "green" }, Math.max(110, list.h));
  y += Math.max(110, list.h) + 36;

  p.text(M, y, CW, "Rules of thumb", { color: "amber", font: "hand", mark: "yellow" });
  p.add("list", M, y + 40, CW, {
    style: "bullet",
    color: "amber",
    items: [
      item(p.id, 4, "Test behaviour (what comes out), not implementation (how)."),
      item(p.id, 5, "A fake is a few lines of code you own; keep it next to the tests."),
      item(p.id, 6, "If a test needs the database, it is probably testing the wrong layer."),
    ],
  });
  return p.toJson();
}

function pitfalls(): Page {
  const p = new PageBuilder("pitfalls", "Blank");
  const spec = coerceSketchnote({
    title: "Clean Architecture cheat sheet",
    subtitle: "Pitfalls to avoid",
    icon: "puzzle",
    sections: [
      { heading: "Fat controllers", icon: "warning", color: "rose", points: ["Rules written in the action method", "Hard to test, easy to copy"], callout: "Move it into a handler." },
      { heading: "Anemic domain", icon: "brain", color: "violet", text: "Entities that are only bags of getters and setters.", callout: "Put the rules inside the entity." },
      { heading: "Leaky layers", icon: "drop", color: "sky", points: ["DbContext inside a handler", "EF types in a DTO"], callout: "Hide it behind an interface." },
      { heading: "Too much structure", icon: "puzzle", color: "amber", text: "Not every CRUD screen needs twelve classes.", callout: "Start simple. Add structure when it hurts." },
      {
        heading: "Which way do arrows point?",
        icon: "arrow",
        color: "emerald",
        wide: true,
        visual: { layout: "flow-right", nodes: [{ id: "a", label: "Api" }, { id: "i", label: "Infrastructure" }, { id: "p", label: "Application" }, { id: "d", label: "Domain" }], edges: [{ from: "a", to: "p" }, { from: "i", to: "p" }, { from: "p", to: "d" }] },
        caption: "Always inward.",
      },
    ],
    takeaway: "Dependencies point inward. Always.",
  });
  if (!spec) throw new Error("The sketchnote could not be drawn.");
  const rows = buildSketchnote(spec, "pitfalls-sketchnote");
  let y = 28;
  for (const row of rows) {
    const e = extent(row);
    const f = Math.min(1, CW / e.w);
    const parts = f < 1 ? (scaleParts(row as never, f) as PageElement[]) : row;
    const s = extent(parts);
    p.place(parts, M + (CW - s.w) / 2 - s.x, y - s.y);
    y += s.h + 10;
  }
  if (y > H - 20) console.warn(`The sketchnote runs past the page (${Math.round(y)} > ${H}): drop a section.`);
  return p.toJson();
}

/* ------------------------------------ Output ---------------------------------- */

const pages = [overview(), why(), dependencyRule(), layers(), domainAndApplication(), infrastructureAndApi(), requestFlow(), testing(), pitfalls()];

for (const page of pages) {
  const e = extent(page.elements);
  console.log(`${page.template.padEnd(7)} ${String(page.elements.length).padStart(4)} elements, bottom ${Math.round(e.y + e.h)}${e.y + e.h > H ? "  <-- runs past the page" : ""}`);
}

// Run from frontend/, so the backend is one folder up.
const out = resolve(process.cwd(), "../backend/src/KaiNoteBook.Application/Samples/clean-architecture.json");
writeFileSync(out, JSON.stringify({ id: NOTEBOOK_ID, key: "clean-architecture", title: "Clean Architecture with ASP.NET", emoji: "🏛️", cover: "Cobalt", pages }) + "\n", "utf8");
console.log(`Wrote ${out}`);
