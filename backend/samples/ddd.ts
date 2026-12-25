/**
 * The sample notebook "DDD building blocks": eight pages on entities, value objects, aggregates and domain events, with the real
 * classes from this app's Domain project (shortened to fit a page). See lib.ts for the helpers and build.ts for how it is written out.
 */
import { AFTER_TABLE, CW, M, PageBuilder, diagram, fit, item, lines, sketchnote, type Sample, type SamplePage } from "./lib";

const ID = "c1ea2a00-5a3b-4c10-9a11-5a3b1e0a0003";

function overview(): SamplePage {
  const p = new PageBuilder(ID, "overview", "Dotted");
  p.text(M, 52, CW, "DDD building blocks", { size: "lg", font: "hand", mark: "yellow", align: "center" });
  p.text(M, 112, CW, "Entities, value objects, aggregates and domain events: the small pieces a rich domain is made of.", { color: "violet", align: "center" });

  p.add("sticky", 470, 150, 298, { text: "Read-only sample: flip through the 8 pages, zoom, export a PDF. Make your own from the dashboard.", color: "yellow" }, 96);

  fit(
    p,
    diagram(
      {
        layout: "mindmap",
        nodes: [
          { id: "ddd", label: "Domain model", highlight: true, icon: "brain" },
          { id: "ent", label: "Entity", icon: "key", color: "amber", details: ["Has an identity", "Lives and changes"] },
          { id: "vo", label: "Value object", icon: "target", color: "sky", details: ["Money, Email", "Equal by value"] },
          { id: "agg", label: "Aggregate", icon: "puzzle", color: "emerald", details: ["One root", "One boundary"] },
          { id: "evt", label: "Domain event", icon: "bell", color: "rose", details: ["Something happened"] },
          { id: "fac", label: "Factory", icon: "gear", color: "violet", details: ["Create()", "Validates first"] },
          { id: "rep", label: "Repository", icon: "database", color: "emerald", details: ["One per aggregate"] },
        ],
        edges: ["ent", "vo", "agg", "evt", "fac", "rep"].map((to) => ({ from: "ddd", to })),
      },
      "overview-mindmap",
    ),
    { x: M, y: 262, w: CW, h: 540 },
  );

  const half = (CW - 24) / 2;
  p.add("list", M, 820, half, { style: "number", color: "violet", items: ["Overview", "Entity or value object?", "Value object: Money", "Value object: Email"].map((t, i) => item(p.id, i, t)) });
  p.add("list", M + half + 24, 820, half, {
    style: "number",
    color: "violet",
    items: ["Entity: identity", "Aggregates", "Domain events", "Cheat sheet"].map((t, i) => item(p.id, i + 4, t)),
  });
  p.text(M, 1000, CW, "Made with Kai NoteBook: hand-drawn diagrams, code, equations, tables, notes and more.", { size: "sm", align: "center" });
  return p.toJson();
}

function entityOrValue(): SamplePage {
  const p = new PageBuilder(ID, "entity-or-value", "Dotted");
  let y = p.title("Entity or value object?", "green");
  y = p.text(M, y + 10, CW, "Ask one question: if two of them look the same, are they the same thing?");

  const w = 346;
  p.add("sticky", M, y + 24, w, { text: "Two notebooks both called “Notes” are still two notebooks. Each has its own identity. That is an entity.", color: "blue" }, 120);
  p.add("sticky", M + w + 28, y + 24, w, { text: "Two amounts of 5 euro are the same 5 euro. Nobody cares which one. That is a value object.", color: "pink" }, 120);
  y += 24 + 120 + 30;

  p.heading(M, y, CW, "Side by side");
  const table = p.add("table", M, y + 40, CW, {
    rows: [
      ["", "Entity", "Value object"],
      ["Defined by", "Its id", "Its values"],
      ["Equal when", "The ids match", "All the values match"],
      ["Changes", "Yes, over its life", "Never: make a new one"],
      ["In this app", "Notebook, Page, User", "Money, Email, Cover"],
    ],
  });
  y = table.y + table.h + AFTER_TABLE;

  p.heading(M, y, CW, "Why prefer value objects", "green", "emerald");
  const list = p.add("list", M, y + 40, CW, {
    style: "bullet",
    color: "emerald",
    items: [
      item(p.id, 0, "A string can hold anything; an Email can only hold an email."),
      item(p.id, 1, "The rule is written once, in the type, not in every place that uses it."),
      item(p.id, 2, "Immutable, so they are safe to share and easy to test."),
    ],
  });
  y = list.y + list.h + 22;
  p.add("sticky", M, y, CW, { text: "Rule of thumb: start with a value object, and only make it an entity when you need to track it over time.", color: "yellow" }, 76);
  return p.toJson();
}

function money(): SamplePage {
  const p = new PageBuilder(ID, "money", "Blank");
  let y = p.title("Value object: Money", "orange");
  p.text(M, y + 8, CW, "An amount with its currency. It can only be made through Create, so a bad one can never exist.", { size: "sm", color: "violet" });

  y += 52;
  const create = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "public sealed record Money",
      "{",
      "    public decimal Amount { get; }",
      "    public string Currency { get; }",
      "",
      "    private Money(decimal amount, string currency)",
      "    {",
      "        Amount = amount;",
      "        Currency = currency;",
      "    }",
      "",
      "    public static Money Create(decimal amount, string currency)",
      "    {",
      "        var code = currency.Trim().ToUpperInvariant();",
      "        if (code.Length != 3)",
      "            throw new DomainException(",
      "                CommonErrors.CurrencyInvalid(currency));",
      "        if (amount < 0)",
      "            throw new DomainException(",
      "                CommonErrors.MoneyNegative);",
      "",
      "        return new Money(Math.Round(amount, 2), code);",
      "    }",
      "}",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "Private constructor, public Create(): validation can't be skipped.", color: "green", note: { for: [create.id] } });
  y = create.y + create.h + 24;

  const ops = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "public static Money operator +(Money left, Money right)",
      "{",
      "    SameCurrency(left, right);   // euro + dollar throws",
      "    return Create(left.Amount + right.Amount, left.Currency);",
      "}",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "Behaviour lives with the data: adding two amounts is Money's job.", color: "blue", note: { for: [ops.id] } });
  y = ops.y + ops.h + 24;

  p.add("list", M, y, CW, {
    style: "bullet",
    color: "amber",
    items: [
      item(p.id, 0, "It is a record, so two Money values with the same amount and currency are equal."),
      item(p.id, 1, "Money can't be negative: to compare two amounts there is Difference()."),
      item(p.id, 2, "The amount is rounded to the currency's own decimals (cents for EUR, none for JPY)."),
    ],
  });
  return p.toJson();
}

function email(): SamplePage {
  const p = new PageBuilder(ID, "email", "Grid");
  let y = p.title("Value object: Email", "blue");
  p.text(M, y + 8, CW, "Normalised on the way in, so two spellings of one address are the same address.", { size: "sm", color: "violet" });

  y += 52;
  const code = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "public sealed partial record Email",
      "{",
      "    public string Value { get; }",
      "    private Email(string value) => Value = value;",
      "",
      "    public static Email Create(string value)",
      "    {",
      "        var normalized = value.Trim().ToLowerInvariant();",
      "        if (!Pattern().IsMatch(normalized))",
      "            throw new DomainException(",
      "                CommonErrors.EmailInvalid(value));",
      "        return new Email(normalized);",
      "    }",
      "",
      "    [GeneratedRegex(@\"^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$\")]",
      "    private static partial Regex Pattern();",
      "}",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "Trim, lower-case, check the shape: once, here, for everyone.", color: "yellow", note: { for: [code.id] } });
  y = code.y + code.h + 26;

  p.heading(M, y, CW, "What Create gives you");
  const table = p.add("table", M, y + 40, CW, {
    rows: [
      ["You write", "You get", "Equal to the first?"],
      ["ada@Example.com", "ada@example.com", "-"],
      ["  ADA@example.COM ", "ada@example.com", "Yes"],
      ["ada@", "DomainException", "No email at all"],
    ],
  });
  y = table.y + table.h + AFTER_TABLE;

  p.add("sticky", M, y, CW, { text: "Every email in the domain (a user, a share invite) is an Email, never a string. A wrong address cannot get as far as the database.", color: "green" }, 84);
  return p.toJson();
}

function entityIdentity(): SamplePage {
  const p = new PageBuilder(ID, "entity", "Blank");
  let y = p.title("Entity: identity", "pink");
  p.text(M, y + 8, CW, "Equal when the ids match, whatever else changed.", { size: "sm", color: "violet" });

  y += 52;
  const entity = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "public abstract class Entity",
      "{",
      "    public Guid Id { get; protected set; }",
      "",
      "    public override bool Equals(object? obj) =>",
      "        obj is Entity other",
      "        && other.GetType() == GetType()",
      "        && other.Id == Id;",
      "",
      "    public override int GetHashCode() =>",
      "        HashCode.Combine(GetType(), Id);",
      "}",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "The base class gives every entity identity-based equality.", color: "purple", note: { for: [entity.id] } });
  y = entity.y + entity.h + 24;

  const rename = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "// An entity guards its own state",
      "public void Rename(string title)",
      "{",
      "    if (string.IsNullOrWhiteSpace(title))",
      "        throw new DomainException(",
      "            NotebookErrors.TitleRequired);",
      "",
      "    Title = title.Trim();",
      "    Touch();   // UpdatedAt = now",
      "}",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "Change goes through a method that checks the rule, never a public setter.", color: "green", note: { for: [rename.id] } });
  y = rename.y + rename.h + 24;

  p.heading(M, y, CW, "Anemic or rich?", "yellow", "amber");
  const table = p.add("table", M, y + 40, CW, {
    rows: [
      ["", "Anemic", "Rich"],
      ["The entity is", "A bag of getters and setters", "Data plus the rules for it"],
      ["Rules live in", "Services, copied around", "The entity, written once"],
    ],
  });
  y = table.y + table.h + AFTER_TABLE - 14;
  p.add("sticky", M, y, CW, { text: "Setters are private. Callers ask the entity to do something; the entity decides if it may.", color: "yellow" }, 70);
  return p.toJson();
}

function aggregates(): SamplePage {
  const p = new PageBuilder(ID, "aggregates", "Dotted");
  let y = p.title("Aggregates", "green");
  p.text(M, y + 8, CW, "A cluster of objects changed as one, through a single root.", { size: "sm", color: "violet" });

  const bottom = fit(
    p,
    diagram(
      {
        layout: "flow-right",
        nodes: [
          { id: "n", label: "Notebook", icon: "puzzle", color: "emerald", details: ["aggregate root"] },
          { id: "p", label: "Page", icon: "document", color: "sky", details: ["AddPage()"] },
          { id: "e", label: "Element", icon: "gear", color: "amber", details: ["AddElement()"] },
        ],
        edges: [
          { from: "n", to: "p", label: "owns" },
          { from: "p", to: "e", label: "owns" },
        ],
      },
      "aggregates",
    ),
    { x: M, y: y + 46, w: CW, h: 300 },
  );

  y = bottom + 20;
  const factory = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "// Notebook: the only way to get a Page",
      "public Page AddPage(int position,",
      "    TemplateChoice? template = null, Guid? id = null) =>",
      "    Page.Create(Id, position, template ?? DefaultChoice, id);",
      "",
      "// Page: the constructor and factory are not public",
      "private Page() { }",
      "internal static Page Create(Guid notebookId, int position,",
      "    TemplateChoice template, Guid? id = null) { /* ... */ }",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "internal: only the Domain project can call it, so a Page can't exist without its notebook.", color: "blue", note: { for: [factory.id] } });
  y = factory.y + factory.h + 24;

  const list = p.add("list", M, y, CW, {
    style: "bullet",
    color: "emerald",
    items: [
      item(p.id, 0, "Outside code reaches a Page or Element only through the root: notebook.AddPage(), page.AddElement()."),
      item(p.id, 1, "The aggregate is the unit of consistency: it is saved and deleted as one."),
      item(p.id, 2, "Keep aggregates small. Here a Page is its own aggregate, so opening a notebook never loads every element."),
    ],
  });
  y = list.y + list.h + 20;
  p.add("sticky", M, y, CW, { text: "One repository per aggregate root: the app has a Notebook repository, and no Element repository at all.", color: "yellow" }, 76);
  return p.toJson();
}

function domainEvents(): SamplePage {
  const p = new PageBuilder(ID, "domain-events", "Grid");
  let y = p.title("Domain events", "orange");
  p.text(M, y + 8, CW, "A fact the domain announces, so other parts can react without the entity knowing them.", { size: "sm", color: "violet" });

  y += 52;
  const event = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "public sealed record NotebookCreatedEvent(",
      "    Guid NotebookId,",
      "    Guid OwnerId,",
      "    string Title,",
      "    string Emoji) : IDomainEvent",
      "{",
      "    public Guid Id { get; } = Guid.NewGuid();",
      "    public DateTimeOffset OccurredOn { get; } =",
      "        DateTimeOffset.UtcNow;",
      "}",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "Named in the past tense: it already happened. A record, so it never changes.", color: "yellow", note: { for: [event.id] } });
  y = event.y + event.h + 24;

  const raise = p.add("code", M, y, 540, {
    language: "csharp",
    code: lines(
      "public static Notebook Create(Guid ownerId, string title)",
      "{",
      "    if (string.IsNullOrWhiteSpace(title))",
      "        throw new DomainException(",
      "            NotebookErrors.TitleRequired);",
      "",
      "    var notebook = new Notebook { /* ... */ };",
      "    notebook.AddDomainEvent(new NotebookCreatedEvent(",
      "        notebook.Id, notebook.OwnerId, notebook.Title,",
      "        notebook.Emoji));",
      "    return notebook;",
      "}",
    ),
  });
  p.add("sticky", 616, y, 152, { text: "The entity records the event. Nothing is sent yet.", color: "blue", note: { for: [raise.id] } });
  y = raise.y + raise.h + 24;

  p.heading(M, y, CW, "What happens next", "pink", "rose");
  const list = p.add("list", M, y + 40, CW, {
    style: "number",
    color: "rose",
    items: [
      item(p.id, 0, "The handler saves the notebook through the unit of work."),
      item(p.id, 1, "Right after a successful save, the unit of work hands the events to a dispatcher."),
      item(p.id, 2, "The dispatcher publishes each one with MediatR to every handler that listens."),
    ],
  });
  y = list.y + list.h + 20;
  p.add("sticky", M, y, CW, { text: "The Domain project has no MediatR at all: IDomainEvent is a plain interface, and only Infrastructure bridges it.", color: "green" }, 76);
  return p.toJson();
}

function cheatSheet(): SamplePage {
  const p = new PageBuilder(ID, "cheat-sheet", "Blank");
  const bottom = sketchnote(
    p,
    {
      title: "DDD building blocks cheat sheet",
      subtitle: "Pick the right piece",
      icon: "brain",
      sections: [
        { heading: "Value object", icon: "target", color: "sky", points: ["No identity, equal by value", "Immutable, made with Create()"], callout: "Money, Email, Cover." },
        { heading: "Entity", icon: "key", color: "amber", points: ["Has an id", "Changes through its methods"], callout: "Notebook, Page, User." },
        { heading: "Aggregate", icon: "puzzle", color: "emerald", text: "A cluster with one root. Outside code goes through the root.", callout: "Keep it small." },
        { heading: "Domain event", icon: "bell", color: "rose", text: "A fact in the past tense that others can react to.", callout: "Raised by the entity, sent after save." },
        {
          heading: "Which one is it?",
          icon: "arrow",
          color: "violet",
          wide: true,
          visual: { layout: "flow-right", nodes: [{ id: "q", label: "Has its own id?" }, { id: "e", label: "Entity" }, { id: "v", label: "Value object" }], edges: [{ from: "q", to: "e", label: "yes" }, { from: "q", to: "v", label: "no" }] },
          caption: "When unsure, start with a value object.",
        },
      ],
      takeaway: "Make invalid states impossible to create.",
    },
    "cheat-sheet-sketchnote",
  );
  if (bottom > 1040) console.warn(`The sketchnote runs past the page (${Math.round(bottom)}): drop a section.`);
  return p.toJson();
}

export function build(): Sample {
  return {
    id: ID,
    order: 3,
    key: "ddd",
    art: "blocks",
    title: "DDD building blocks",
    emoji: "🧱",
    cover: "Forest",
    pages: [overview(), entityOrValue(), money(), email(), entityIdentity(), aggregates(), domainEvents(), cheatSheet()],
  };
}
