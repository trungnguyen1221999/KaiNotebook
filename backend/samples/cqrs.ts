/**
 * The sample notebook "CQRS with MediatR": eight pages that follow how this app splits what changes data from what reads it. The code is
 * the app's own (shortened to fit a page). See lib.ts for the helpers and build.ts for how it is written out.
 */
import { AFTER_TABLE, CW, M, PageBuilder, diagram, fit, item, lines, sketchnote, type Sample, type SamplePage } from "./lib";

const ID = "c1ea2a00-5a3b-4c10-9a11-5a3b1e0a0002";

function overview(): SamplePage {
  const p = new PageBuilder(ID, "overview", "Dotted");
  p.text(M, 52, CW, "CQRS with MediatR", { size: "lg", font: "hand", mark: "yellow", align: "center" });
  p.text(M, 112, CW, "Commands change things, queries read them. How one small idea keeps an ASP.NET app easy to follow.", { color: "violet", align: "center" });

  p.add("sticky", 470, 150, 298, { text: "Read-only sample: flip through the 8 pages, zoom, export a PDF. Make your own from the dashboard.", color: "yellow" }, 96);

  fit(
    p,
    diagram(
      {
        layout: "mindmap",
        nodes: [
          { id: "cq", label: "CQRS", highlight: true, icon: "puzzle" },
          { id: "cmd", label: "Commands", icon: "gear", color: "amber", details: ["Change state", "Return a Result"] },
          { id: "qry", label: "Queries", icon: "search", color: "sky", details: ["Only read", "Return a DTO"] },
          { id: "hnd", label: "Handlers", icon: "brain", color: "emerald", details: ["One per request", "Small and focused"] },
          { id: "pip", label: "Pipeline", icon: "shield", color: "violet", details: ["Behaviors", "Cross-cutting"] },
          { id: "evt", label: "Domain events", icon: "bell", color: "rose", details: ["Raised by entities", "Handled after save"] },
          { id: "tst", label: "Testing", icon: "checklist", color: "emerald", details: ["Fakes", "No database"] },
        ],
        edges: ["cmd", "qry", "hnd", "pip", "evt", "tst"].map((to) => ({ from: "cq", to })),
      },
      "overview-mindmap",
    ),
    { x: M, y: 262, w: CW, h: 540 },
  );

  const half = (CW - 24) / 2;
  p.add("list", M, 820, half, { style: "number", color: "violet", items: ["Overview", "One model for everything?", "Commands and queries", "A command, in full"].map((t, i) => item(p.id, i, t)) });
  p.add("list", M + half + 24, 820, half, {
    style: "number",
    color: "violet",
    items: ["A query, in full", "The pipeline", "Domain events", "Testing and pitfalls"].map((t, i) => item(p.id, i + 4, t)),
  });
  p.text(M, 1000, CW, "Made with Kai NoteBook: hand-drawn diagrams, code, equations, tables, notes and more.", { size: "sm", align: "center" });
  return p.toJson();
}

function oneModel(): SamplePage {
  const p = new PageBuilder(ID, "one-model", "Dotted");
  let y = p.title("One model for everything?", "green");
  y = p.text(M, y + 10, CW, "A classic service has one NotebookService with a method for everything. It works, until the reading side and the writing side want different things.");

  const w = 224;
  p.add("sticky", M, y + 24, w, { text: "Writes need rules, ownership checks and a transaction.", color: "pink" }, 112);
  p.add("sticky", M + w + 24, y + 24, w, { text: "Reads need speed: joins, paging and a shape the screen wants.", color: "blue" }, 112);
  p.add("sticky", M + 2 * (w + 24), y + 24, w, { text: "One class doing both grows until nobody dares touch it.", color: "orange" }, 112);
  y += 24 + 112 + 30;

  p.heading(M, y, CW, "A service class versus CQRS");
  const table = p.add("table", M, y + 40, CW, {
    rows: [
      ["Concern", "One service class", "CQRS"],
      ["Shape of the code", "NotebookService with 30 methods", "One small class per use case"],
      ["Changing one thing", "Open the big file, hope", "Open the one handler"],
      ["Read model", "The same entity as the write", "A DTO made for the screen"],
      ["Adding a rule to every call", "Copy it into each method", "One pipeline behavior"],
    ],
  });
  y = table.y + table.h + AFTER_TABLE;

  p.heading(M, y, CW, "What you get", "green", "emerald");
  const list = p.add("list", M, y + 40, CW, {
    style: "bullet",
    color: "emerald",
    items: [
      item(p.id, 0, "Every use case has a name you can search for"),
      item(p.id, 1, "A new feature is a new file, not an edit to a giant one"),
      item(p.id, 2, "Reads and writes can be tuned on their own"),
      item(p.id, 3, "Cross-cutting rules live in one place"),
    ],
  });
  y = list.y + list.h + 24;
  p.add("sticky", M, y, CW, { text: "CQRS here is the light version: one database, two kinds of request. No event sourcing, no separate read store. Reach for those only when you need them.", color: "yellow" }, 84);
  p.text(M, 986, CW, "“A command changes the world. A query only looks at it.”", { color: "amber", font: "serif", align: "center" });
  return p.toJson();
}

function commandsAndQueries(): SamplePage {
  const p = new PageBuilder(ID, "commands-queries", "Grid");
  let y = p.title("Commands and queries", "yellow");
  p.text(M, y + 8, CW, "Two kinds of request, two kinds of answer.", { size: "sm", color: "violet" });

  const bottom = fit(
    p,
    diagram(
      {
        layout: "flow-right",
        nodes: [
          { id: "c", label: "Controller", icon: "globe", color: "sky" },
          { id: "s", label: "ISender", icon: "mail", color: "violet", details: ["MediatR"] },
          { id: "k", label: "Command or query", icon: "search", color: "emerald", details: ["RenameNotebook", "GetNotebook"] },
          { id: "h", label: "Handler", icon: "gear", color: "amber", details: ["exactly one"] },
          { id: "r", label: "Answer", icon: "checklist", color: "rose", details: ["a Result, or a DTO"] },
        ],
        edges: [
          { from: "c", to: "s", label: "Send()" },
          { from: "s", to: "k" },
          { from: "k", to: "h" },
          { from: "h", to: "r" },
        ],
      },
      "commands-queries",
    ),
    { x: M, y: y + 50, w: CW, h: 400 },
  );

  y = bottom + 20;
  const table = p.add("table", M, y, CW, {
    rows: [
      ["", "Command", "Query"],
      ["Intent", "Do something", "Ask something"],
      ["Changes data", "Yes", "Never"],
      ["Named like", "CreateNotebook, InviteByEmail", "GetNotebook, GetShareSettings"],
      ["Returns", "Result<T>: success or an error message", "The data (or null if not found)"],
      ["Transaction", "Saved once, through the unit of work", "None, nothing to save"],
    ],
  });
  y = table.y + table.h + AFTER_TABLE - 14;

  p.add("sticky", M, y, CW, { text: "In this app both are plain C# records that implement IRequest<T>. The command carries what to do, the handler does it.", color: "green" }, 84);
  return p.toJson();
}

function aCommand(): SamplePage {
  const p = new PageBuilder(ID, "command", "Blank");
  let y = p.title("A command, in full", "orange");
  p.text(M, y + 8, CW, "Renaming a notebook: who may do it, what the domain checks, what comes back.", { size: "sm", color: "violet" });

  y += 52;
  const record = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "public sealed record RenameNotebookCommand(",
      "    Guid NotebookId,",
      "    Guid RequestingUserId,",
      "    string Title)",
      "    : IRequest<Result<NotebookDto>>;",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "Just data. A record, so it is immutable and easy to compare in tests.", color: "yellow", note: { for: [record.id] } });
  y = record.y + record.h + 22;

  const handler = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "public async Task<Result<NotebookDto>> Handle(",
      "    RenameNotebookCommand request, CancellationToken ct)",
      "{",
      "    var notebook = await _notebooks.FirstOrDefaultAsync(",
      "        new NotebookWithSharesByIdSpecification(",
      "            request.NotebookId), ct);",
      "",
      "    if (notebook is null)",
      "        return Result.Failure<NotebookDto>(",
      "            NotebookApplicationErrors.NotFound);",
      "",
      "    if (notebook.OwnerId != request.RequestingUserId)",
      "        return Result.Failure<NotebookDto>(",
      "            NotebookApplicationErrors.OwnerOnly);",
      "",
      "    try { notebook.Rename(request.Title); }",
      "    catch (DomainException ex)",
      "    {",
      "        return Result.Failure<NotebookDto>(ex.Message);",
      "    }",
      "",
      "    await _unitOfWork.SaveChangesAsync(ct);",
      "    return Result.Success(await NotebookDtoFactory",
      "        .CreateAsync(_storage, notebook, ct));",
      "}",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "The handler finds, checks, asks the domain to change itself, then saves once.", color: "blue", note: { for: [handler.id] } });
  y = handler.y + handler.h + 24;

  p.add("list", M, y, CW, {
    style: "bullet",
    color: "amber",
    items: [
      item(p.id, 0, "Not found and not allowed are normal outcomes, so they come back as a Result."),
      item(p.id, 1, "The title rule lives in Notebook.Rename, not here: the handler never duplicates it."),
    ],
  });
  return p.toJson();
}

function aQuery(): SamplePage {
  const p = new PageBuilder(ID, "query", "Blank");
  let y = p.title("A query, in full", "blue");
  p.text(M, y + 8, CW, "Opening a notebook: find it, work out the caller's role, return a DTO. Nothing is saved.", { size: "sm", color: "violet" });

  y += 52;
  const handler = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "public sealed record GetNotebookQuery(",
      "    Guid NotebookId,",
      "    Guid RequestingUserId,",
      "    string? RequestingUserEmail)",
      "    : IRequest<NotebookWithRoleDto?>;",
      "",
      "public async Task<NotebookWithRoleDto?> Handle(",
      "    GetNotebookQuery request, CancellationToken ct)",
      "{",
      "    var notebook = await _notebooks.FirstOrDefaultAsync(",
      "        new NotebookWithSharesByIdSpecification(",
      "            request.NotebookId), ct);",
      "    if (notebook is null) return null;",
      "",
      "    var role = NotebookAccess.Resolve(notebook,",
      "        request.RequestingUserId,",
      "        request.RequestingUserEmail);",
      "",
      "    return role is null ? null",
      "        : new NotebookWithRoleDto(await NotebookDtoFactory",
      "            .CreateAsync(_storage, notebook, ct),",
      "            role.Value);",
      "}",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "No unit of work and no SaveChanges: a query has nothing to commit.", color: "green", note: { for: [handler.id] } });
  y = handler.y + handler.h + 24;

  p.heading(M, y, CW, "Why 404 for no access?", "pink", "rose");
  const list = p.add("list", M, y + 40, CW, {
    style: "bullet",
    color: "rose",
    items: [
      item(p.id, 0, "Not found and no access both return null, so the API answers 404 either way."),
      item(p.id, 1, "That way nobody can find out which notebook ids exist by trying them."),
      item(p.id, 2, "The role (owner, edit, view) travels with the DTO, so the screen knows what to enable."),
    ],
  });
  y = list.y + list.h + 20;
  p.add("sticky", M, y, CW, { text: "A specification (NotebookWithSharesByIdSpecification) says what to load. The handler never writes a query of its own.", color: "yellow" }, 84);
  return p.toJson();
}

function pipeline(): SamplePage {
  const p = new PageBuilder(ID, "pipeline", "Dotted");
  let y = p.title("The pipeline", "violet");
  p.text(M, y + 8, CW, "Behaviors wrap every request, like middleware for use cases.", { size: "sm", color: "violet" });

  const bottom = fit(
    p,
    diagram(
      {
        layout: "flow-right",
        nodes: [
          { id: "c", label: "Controller", icon: "globe", color: "sky" },
          { id: "s", label: "ISender", icon: "mail", color: "violet" },
          { id: "b", label: "Behavior", icon: "shield", color: "rose", details: ["DemoPrivacy"] },
          { id: "h", label: "Handler", icon: "gear", color: "amber" },
        ],
        edges: [
          { from: "c", to: "s", label: "Send()" },
          { from: "s", to: "b" },
          { from: "b", to: "h", label: "next()" },
        ],
      },
      "pipeline",
    ),
    { x: M, y: y + 46, w: CW, h: 200 },
  );

  y = bottom + 12;
  const behavior = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "public sealed class DemoPrivacyBehavior<TRequest, TResponse>",
      "    : IPipelineBehavior<TRequest, TResponse>",
      "    where TRequest : notnull",
      "{",
      "    public async Task<TResponse> Handle(",
      "        TRequest request,",
      "        RequestHandlerDelegate<TResponse> next,",
      "        CancellationToken ct)",
      "    {",
      "        if (!_session.IsDemo)",
      "            return await next(ct);",
      "",
      "        var response = await next(ct);",
      "        return /* emails and keys hidden */ response;",
      "    }",
      "}",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "Runs for every request. The handlers never know it is there.", color: "purple", note: { for: [behavior.id] } });
  y = behavior.y + behavior.h + 22;

  const wiring = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "services.AddMediatR(cfg =>",
      "{",
      "    cfg.RegisterServicesFromAssembly(assembly);",
      "    cfg.AddOpenBehavior(typeof(DemoPrivacyBehavior<,>));",
      "});",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "One line, and every command and query goes through it.", color: "yellow", note: { for: [wiring.id] } });
  y = wiring.y + wiring.h + 18;

  p.text(M, y, CW, "In this app the admin demo account sees masked emails and keys. A new admin use case cannot forget to hide them: the behavior covers it.", { size: "sm", color: "violet" });
  return p.toJson();
}

function domainEvents(): SamplePage {
  const p = new PageBuilder(ID, "domain-events", "Grid");
  let y = p.title("Domain events", "pink");
  p.text(M, y + 8, CW, "Something happened. Whoever cares can react, after the change is saved.", { size: "sm", color: "violet" });

  const bottom = fit(
    p,
    diagram(
      {
        layout: "flow-right",
        nodes: [
          { id: "e", label: "Entity", icon: "brain", color: "emerald", details: ["AddDomainEvent()"] },
          { id: "u", label: "Unit of work", icon: "database", color: "violet", details: ["SaveChanges"] },
          { id: "d", label: "Dispatcher", icon: "mail", color: "sky" },
          { id: "h", label: "Handler", icon: "gear", color: "amber", details: ["reacts"] },
        ],
        edges: [
          { from: "e", to: "u", label: "saved" },
          { from: "u", to: "d", label: "events" },
          { from: "d", to: "h", label: "Publish()" },
        ],
      },
      "domain-events",
    ),
    { x: M, y: y + 46, w: CW, h: 250 },
  );

  y = bottom + 16;
  const handler = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "public sealed class NotebookDeletedEventHandler",
      "    : INotificationHandler<",
      "        DomainEventNotification<NotebookDeletedEvent>>",
      "{",
      "    public async Task Handle(",
      "        DomainEventNotification<NotebookDeletedEvent> n,",
      "        CancellationToken ct)",
      "    {",
      "        // delete the files the notebook left in storage",
      "    }",
      "}",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "The notebook is already gone when this runs.", color: "blue", note: { for: [handler.id] } });
  y = handler.y + handler.h + 22;

  const list = p.add("list", M, y, CW, {
    style: "bullet",
    color: "rose",
    items: [
      item(p.id, 0, "The entity only says what happened. It knows nothing about storage or email."),
      item(p.id, 1, "Events go out after SaveChanges, so a failed save sends nothing."),
      item(p.id, 2, "A handler that fails is logged, not allowed to undo the change."),
    ],
  });
  y = list.y + list.h + 18;
  p.add("sticky", M, y, CW, { text: "Command: do this. Event: this happened. A command can be refused; an event cannot, it is already true.", color: "yellow" }, 76);
  return p.toJson();
}

function testingAndPitfalls(): SamplePage {
  const p = new PageBuilder(ID, "testing-pitfalls", "Blank");
  const bottom = sketchnote(
    p,
    {
      title: "CQRS cheat sheet",
      subtitle: "Testing and pitfalls",
      icon: "puzzle",
      sections: [
        { heading: "Test a handler", icon: "checklist", color: "emerald", points: ["Fake repository, fake unit of work", "Send the command, check the Result"], callout: "No database needed." },
        { heading: "Reads stay reads", icon: "search", color: "sky", text: "A query that saves is a command in disguise.", callout: "Keep reads read-only." },
        { heading: "Fat handlers", icon: "warning", color: "rose", points: ["Rules written in the handler", "Copy-pasted checks"], callout: "Move rules into the entity." },
        { heading: "Too many layers", icon: "puzzle", color: "amber", text: "A one-line read does not need a command, a handler, a DTO and a mapper.", callout: "Start simple." },
        {
          heading: "Where does it go?",
          icon: "arrow",
          color: "violet",
          wide: true,
          visual: { layout: "flow-right", nodes: [{ id: "a", label: "Api" }, { id: "m", label: "MediatR" }, { id: "h", label: "Handler" }, { id: "d", label: "Domain" }], edges: [{ from: "a", to: "m" }, { from: "m", to: "h" }, { from: "h", to: "d" }] },
          caption: "Thin controller, small handler, smart domain.",
        },
      ],
      takeaway: "One request, one handler, one job.",
    },
    "testing-pitfalls-sketchnote",
  );
  if (bottom > 1040) console.warn(`The sketchnote runs past the page (${Math.round(bottom)}): drop a section.`);
  return p.toJson();
}

export function build(): Sample {
  return {
    id: ID,
    order: 2,
    key: "cqrs",
    art: "lanes",
    title: "CQRS with MediatR",
    emoji: "🔀",
    cover: "Sunset",
    pages: [overview(), oneModel(), commandsAndQueries(), aCommand(), aQuery(), pipeline(), domainEvents(), testingAndPitfalls()],
  };
}
