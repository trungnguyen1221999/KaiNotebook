/**
 * The sample notebook "Clean Architecture with ASP.NET": ten pages with hand-drawn diagrams, tables, real C# from this app, notes
 * and a cheat sheet. See lib.ts for the helpers and build.ts for how it is written out.
 */
import { AFTER_TABLE, CW, M, PageBuilder, W, diagram, fit, item, lines, sketchnote, type Sample, type SamplePage } from "./lib";

const ID = "c1ea2a00-5a3b-4c10-9a11-5a3b1e0a0001";

function overview(): SamplePage {
  const p = new PageBuilder(ID, "overview", "Dotted");
  p.text(M, 52, CW, "Clean Architecture with ASP.NET", { size: "lg", font: "hand", mark: "yellow", align: "center" });
  p.text(M, 112, CW, "A hands-on field guide: the layers, the dependency rule, and real code from this very app.", { color: "violet", align: "center" });

  p.add("sticky", 470, 150, 298, { text: "Read-only sample: flip through the 10 pages, zoom, export a PDF. Make your own from the dashboard.", color: "yellow" }, 96);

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
        edges: ["dom", "app", "inf", "api", "dep", "tst"].map((to) => ({ from: "ca", to })),
      },
      "overview-mindmap",
    ),
    { x: M, y: 262, w: CW, h: 540 },
  );

  const half = (CW - 24) / 2;
  p.add("list", M, 820, half, { style: "number", color: "violet", items: ["Overview", "Why bother?", "The Dependency Rule", "The four projects", "Domain: rules inside"].map((t, i) => item(p.id, i, t)) });
  p.add("list", M + half + 24, 820, half, {
    style: "number",
    color: "violet",
    items: ["Application: one use case", "Infrastructure and API", "A request, end to end", "Testing without a database", "Pitfalls and a cheat sheet"].map((t, i) => item(p.id, i + 5, t)),
  });
  p.text(M, 1000, CW, "Made with Kai NoteBook: hand-drawn diagrams, code, equations, tables, notes and more.", { size: "sm", align: "center" });
  return p.toJson();
}

function why(): SamplePage {
  const p = new PageBuilder(ID, "why", "Dotted");
  let y = p.title("Why bother with Clean Architecture?", "green");
  y = p.text(M, y + 10, CW, "Most apps start simple and slowly turn into a ball of mud: controllers that talk to the database, business rules hidden in SQL, and tests that need a running server.");

  const w = 224;
  p.add("sticky", M, y + 24, w, { text: "Change the database and you rewrite half the app.", color: "pink" }, 112);
  p.add("sticky", M + w + 24, y + 24, w, { text: "Business rules can't be tested without HTTP and a database.", color: "blue" }, 112);
  p.add("sticky", M + 2 * (w + 24), y + 24, w, { text: "Goal: the rules don't know the framework exists.", color: "green" }, 112);
  y += 24 + 112 + 30;

  p.heading(M, y, CW, "N-tier versus Clean");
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

  p.heading(M, y, CW, "What you get", "green", "emerald");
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

function dependencyRule(): SamplePage {
  const p = new PageBuilder(ID, "dependency-rule", "Grid");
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
  rings.slice(0, 3).forEach((ring) => {
    p.text(cx - 170, cy - ring.r + 14, 340, ring.name, { size: "md", font: "hand", align: "center" });
    p.text(cx - 170, cy - ring.r + 44, 340, ring.sub, { size: "sm", font: "print", align: "center" });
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

function layers(): SamplePage {
  const p = new PageBuilder(ID, "layers", "Dotted");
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

  p.heading(M, y, CW, "On disk");
  const tree = p.add("code", M, y + 40, CW, {
    language: "bash",
    code: lines(
      "backend/",
      "├─ src/",
      "│  ├─ KaiNoteBook.Domain          no dependencies at all",
      "│  ├─ KaiNoteBook.Application     references Domain",
      "│  ├─ KaiNoteBook.Infrastructure  implements Application's interfaces",
      "│  └─ KaiNoteBook.Api             composition root + controllers",
      "└─ tests/",
      "   └─ KaiNoteBook.Application.UnitTests   fakes, not a database",
    ),
  });
  y = tree.y + tree.h + 28;

  p.add("sticky", M, y, 346, { text: "The .csproj references enforce the rule: Domain has no ProjectReference, so it can't reach outward even by accident.", color: "purple" }, 120);
  p.add("sticky", M + 374, y, 346, { text: "Program.cs is the composition root: the one place that knows every layer and wires each interface to its implementation.", color: "yellow" }, 120);
  return p.toJson();
}

function domain(): SamplePage {
  const p = new PageBuilder(ID, "domain", "Blank");
  let y = p.title("Domain: the rules live inside", "orange");
  p.text(M, y + 8, CW, "Objects protect their own state, so an invalid one can never exist.", { size: "sm", color: "violet" });

  y += 52;
  const money = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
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
    ),
  });
  p.add("sticky", 616, y, 152, { text: "Private constructor + Create(): an invalid Money can never exist.", color: "green", note: { for: [money.id] } });
  y = money.y + money.h + 28;

  const rename = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "// An entity guards its own state too",
      "public void Rename(string title)",
      "{",
      "    if (string.IsNullOrWhiteSpace(title))",
      "        throw new DomainException(",
      "            NotebookErrors.TitleRequired);",
      "",
      "    Title = title.Trim();",
      "    Touch();",
      "}",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "Callers can't skip the check: the only way to rename is this method.", color: "blue", note: { for: [rename.id] } });
  y = rename.y + rename.h + 28;

  p.heading(M, y, CW, "Three building blocks", "pink", "rose");
  p.add("list", M, y + 40, CW, {
    style: "bullet",
    color: "rose",
    items: [
      item(p.id, 0, "Value object: no identity, compared by value, immutable (Money, Email)."),
      item(p.id, 1, "Entity: has an identity and a life cycle (Notebook, User)."),
      item(p.id, 2, "Aggregate: a cluster changed only through its root (a Notebook owns its pages)."),
    ],
  });
  return p.toJson();
}

function application(): SamplePage {
  const p = new PageBuilder(ID, "application", "Blank");
  let y = p.title("Application: one use case", "green");
  p.text(M, y + 8, CW, "A command says what to do. A handler coordinates, through interfaces it does not implement.", { size: "sm", color: "violet" });

  y += 52;
  const handler = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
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
    ),
  });
  p.add("sticky", 616, y, 152, { text: "The handler only knows interfaces declared in Application. No EF Core, no HTTP.", color: "blue", note: { for: [handler.id] } });
  y = handler.y + handler.h + 24;

  const list = p.add("list", M, y, CW, {
    style: "bullet",
    color: "sky",
    items: [item(p.id, 0, "Commands change state, queries read it. Each is one small class."), item(p.id, 1, "A rule failure comes back as a Result, not an exception.")],
  });
  y = list.y + list.h + 12;

  p.add("sticky", M, y + 8, CW, { text: "Handler → IRepository ← EfRepository. Both arrows point at the interface, which lives in Application: the handler depends on the port, the adapter (in Infrastructure) implements it.", color: "yellow" }, 100);
  return p.toJson();
}

function infrastructureAndApi(): SamplePage {
  const p = new PageBuilder(ID, "infrastructure-api", "Blank");
  let y = p.title("Plugging in the outside world", "blue");
  p.text(M, y + 8, CW, "Application declares a port. Infrastructure supplies the adapter. The API only translates HTTP.", { size: "sm", color: "violet" });
  y += 52;

  const port = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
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
    ),
  });
  p.add("sticky", 616, y, 152, { text: "Swap the provider by changing one line of registration.", color: "yellow", note: { for: [port.id] } });
  y = port.y + port.h + 22;

  const wiring = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "// Composition root: AddInfrastructure()",
      "services.AddScoped<IUnitOfWork, UnitOfWork>();",
      "services.AddScoped(typeof(IRepository<>),",
      "                   typeof(EfRepository<>));",
      "services.AddScoped<IEmailSender, SendGridEmailSender>();",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "One generic repository serves every aggregate.", color: "purple", note: { for: [wiring.id] } });
  y = wiring.y + wiring.h + 22;

  const controller = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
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
    ),
  });
  p.add("sticky", 616, y, 152, { text: "A thin controller: HTTP in, command out. No rules live here.", color: "orange", note: { for: [controller.id] } });
  return p.toJson();
}

function requestFlow(): SamplePage {
  const p = new PageBuilder(ID, "request-flow", "Dotted");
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
  const learn = "https://learn.microsoft.com/dotnet/architecture/modern-web-apps-azure/common-web-application-architectures";
  const bob = "https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html";
  p.add("link", M, y, half, { url: learn, preview: { url: learn, kind: "page", title: "Common web application architectures", description: "Microsoft's guide to layered, clean and onion designs for ASP.NET Core.", siteName: "Microsoft Learn" } }, 108);
  p.add("link", M + half + 20, y, half, { url: bob, preview: { url: bob, kind: "page", title: "The Clean Architecture", description: "The original essay by Robert C. Martin (Uncle Bob).", siteName: "Clean Coder Blog" } }, 108);
  return p.toJson();
}

function testing(): SamplePage {
  const p = new PageBuilder(ID, "testing", "Grid");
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

  p.heading(M, y, CW, "A handler test, no mocks framework");
  const test = p.add("code", M, y + 40, CW, {
    language: "csharp",
    code: lines(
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
    ),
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
  const boxH = Math.max(110, list.h);
  p.add("sticky", M + 440, y, 280, { text: "This app has 350 unit tests that run in about 20 seconds, with no database and no network.", color: "green" }, boxH);
  y += boxH + 36;

  p.heading(M, y, CW, "Rules of thumb", "yellow", "amber");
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

function pitfalls(): SamplePage {
  const p = new PageBuilder(ID, "pitfalls", "Blank");
  const bottom = sketchnote(
    p,
    {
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
    },
    "pitfalls-sketchnote",
  );
  if (bottom > 1040) console.warn(`The sketchnote runs past the page (${Math.round(bottom)}): drop a section.`);
  return p.toJson();
}

export function build(): Sample {
  return {
    id: ID,
    order: 1,
    key: "clean-architecture",
    art: "onion",
    title: "Clean Architecture with ASP.NET",
    emoji: "🏛️",
    cover: "Cobalt",
    pages: [overview(), why(), dependencyRule(), layers(), domain(), application(), infrastructureAndApi(), requestFlow(), testing(), pitfalls()],
  };
}
