using System.Text.Json;
using System.Text.Json.Nodes;
using KaiNoteBook.Application.Drawing;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Templates;

namespace KaiNoteBook.Application.Ai;

/// <summary>What one tool call did: the changes to make on the page (an op) and what to tell the model, or why it failed.</summary>
public sealed record ToolOutcome(bool Ok, JsonObject? Result, JsonObject? Op, string? Error)
{
    public static ToolOutcome Success(JsonObject result, JsonObject op) => new(true, result, op, null);

    /// <summary>A tool that only reads (a search): it answers the model and changes nothing on the page.</summary>
    public static ToolOutcome Success(JsonObject result) => new(true, result, null, null);

    public static ToolOutcome Failure(string error) => new(false, null, null, error);
}

/// <summary>
/// Applies the AI's tool calls to a working copy of the page, so later calls in the same run can refer to what earlier
/// ones created. It checks each call and turns it into an op for the browser, which places it on the page.
/// </summary>
public sealed class AgentWorkspace
{
    private const int MaxNewPages = 10;

    private static readonly string[] InkColors = ["ink", "violet", "sky", "rose", "amber", "emerald"];
    private static readonly string[] StickyColors = ["yellow", "pink", "blue", "green", "purple", "orange"];
    private static readonly string[] Fonts = ["print", "hand", "sans", "serif", "mono"];
    private static readonly string[] MarkColors = ["yellow", "green", "pink", "blue", "orange", "violet"];
    private static readonly string[] ShapeKinds = ["rect", "ellipse", "line", "arrow"];
    private static readonly string[] Sizes = ["sm", "md", "lg"];
    private static readonly string[] ListStyles = ["bullet", "number", "check"];
    private static readonly string[] CodeLanguages = ["typescript", "javascript", "tsx", "python", "sql", "json", "bash", "css", "html", "yaml", "markdown", "diff"];
    private static readonly string[] AuthorableTypes = ["text", "sticky", "shape", "table", "link", "code", "equation", "list"];

    private static readonly Dictionary<string, string> LanguageAliases = new()
    {
        ["ts"] = "typescript", ["js"] = "javascript", ["jsx"] = "javascript", ["py"] = "python", ["sh"] = "bash", ["shell"] = "bash",
        ["zsh"] = "bash", ["console"] = "bash", ["yml"] = "yaml", ["md"] = "markdown", ["htm"] = "html", ["postgres"] = "sql", ["postgresql"] = "sql",
    };

    private sealed record Known(string Type, JsonObject? Data);

    private readonly Guid _currentPageId;
    private readonly Dictionary<Guid, Known> _known = [];
    private readonly HashSet<Guid> _pages;

    public List<JsonObject> Ops { get; } = [];

    public AgentWorkspace(Guid currentPageId, IEnumerable<Element> elementsOnPage, IEnumerable<Guid> pageIds)
    {
        _currentPageId = currentPageId;
        _pages = [.. pageIds];
        foreach (var el in elementsOnPage) _known[el.Id] = new Known(el.Type, Parse(el.DataJson));
    }

    /// <summary>Runs one tool call and returns what to tell the model, or why it failed.</summary>
    public ToolOutcome Run(string name, string argumentsJson)
    {
        JsonObject args;
        try
        {
            args = string.IsNullOrWhiteSpace(argumentsJson) ? [] : JsonNode.Parse(argumentsJson) as JsonObject ?? throw new JsonException();
        }
        catch (JsonException)
        {
            return ToolOutcome.Failure("Arguments were not valid JSON.");
        }

        return name switch
        {
            AgentTools.AddElement => Add(args),
            AgentTools.UpdateElement => Update(args),
            AgentTools.DeleteElement => Delete(args),
            AgentTools.CreatePage => CreatePage(args),
            AgentTools.DrawDiagram => DrawDiagram(args),
            AgentTools.DrawIllustration => DrawIllustration(args),
            AgentTools.DrawSketchnote => DrawSketchnote(args),
            _ => ToolOutcome.Failure($"Unknown tool {name}."),
        };
    }

    /* ------------------------------ Elements ------------------------------ */

    private ToolOutcome Add(JsonObject args)
    {
        var type = Str(args, "type");
        if (type is null || !AuthorableTypes.Contains(type)) return ToolOutcome.Failure($"type: must be one of {string.Join(", ", AuthorableTypes)}.");

        var pageId = PageFor(args);
        var data = BuildData(type, args);
        if (Check(type, data) is { } problem) return ToolOutcome.Failure(problem);

        var id = Guid.NewGuid();
        _known[id] = new Known(type, data);
        var place = Place(args);
        if (Str(args, "zone") is { Length: > 0 and <= 32 } zone) place["zone"] = zone;
        if (Str(args, "slot") is { Length: > 0 and <= 32 } slot) place["slot"] = slot;

        return Emit(
            new JsonObject { ["op"] = "add", ["id"] = id, ["pageId"] = pageId, ["element"] = new JsonObject { ["type"] = type, ["data"] = data }, ["place"] = place },
            new JsonObject { ["id"] = id, ["page_id"] = pageId });
    }

    private ToolOutcome Update(JsonObject args)
    {
        if (!Guid.TryParse(Str(args, "id"), out var id) || !_known.TryGetValue(id, out var el))
            return ToolOutcome.Failure($"No element with id {Str(args, "id")} on this page.");

        var geometry = Place(args);
        JsonObject? patch = null;
        if (AuthorableTypes.Contains(el.Type))
        {
            var changes = PatchData(el.Type, args);
            if (changes.Count > 0)
            {
                var merged = el.Data?.DeepClone() as JsonObject ?? [];
                foreach (var (key, value) in changes) merged[key] = value?.DeepClone();
                if (Check(el.Type, merged) is { } problem) return ToolOutcome.Failure(problem);
                patch = changes;
                _known[id] = el with { Data = merged };
            }
        }
        if (patch is null && geometry.Count == 0) return ToolOutcome.Failure("Nothing to change for this element type.");

        var op = new JsonObject { ["op"] = "update", ["id"] = id, ["place"] = geometry };
        if (patch is not null) op["data"] = patch;
        return Emit(op, new JsonObject { ["id"] = id, ["updated"] = true });
    }

    private ToolOutcome Delete(JsonObject args)
    {
        if (!Guid.TryParse(Str(args, "id"), out var id) || !_known.Remove(id))
            return ToolOutcome.Failure($"No element with id {Str(args, "id")} on this page.");
        return Emit(new JsonObject { ["op"] = "delete", ["id"] = id }, new JsonObject { ["id"] = id, ["deleted"] = true });
    }

    private ToolOutcome CreatePage(JsonObject args)
    {
        if (Ops.Count(o => (string?)o["op"] == "create_page") >= MaxNewPages) return ToolOutcome.Failure("Too many new pages in one run.");
        var template = Str(args, "template");
        if (template is not null && !TemplateKeys.Contains(template)) return ToolOutcome.Failure($"template: must be one of {string.Join(", ", TemplateKeys)}.");

        var pageId = Guid.NewGuid();
        _pages.Add(pageId);
        var op = new JsonObject { ["op"] = "create_page", ["pageId"] = pageId };
        if (template is not null) op["template"] = template;
        return Emit(op, new JsonObject { ["page_id"] = pageId });
    }

    private static readonly HashSet<string> TemplateKeys = [.. Enum.GetValues<Template>().Select(BuiltInTemplates.KeyOf)];

    /* ------------------------------ Drawings ------------------------------ */

    // The browser corrects near-miss colors, shapes and lengths before it draws, so only the essentials are checked here.
    private ToolOutcome DrawDiagram(JsonObject args)
    {
        if (args["nodes"] is not JsonArray nodes || !nodes.OfType<JsonObject>().Any(n => HasText(n, "id") && HasText(n, "label")))
            return ToolOutcome.Failure("The diagram needs a nodes array with at least one node that has an id and a label.");

        var pageId = PageFor(args);
        var id = Guid.NewGuid();
        var built = DrawingEngine.Diagram(Spec(args), id.ToString());
        if (built is null) return ToolOutcome.Failure("The diagram couldn't be drawn. Give it labeled nodes (each with an id and a label) and edges between their ids.");

        var edges = args["edges"] is JsonArray e ? e.Count : 0;
        return Emit(
            DrawingOp("diagram", id, pageId, built),
            new JsonObject
            {
                ["diagram_id"] = id,
                ["page_id"] = pageId,
                ["nodes"] = nodes.Count,
                ["edges"] = edges,
                ["placement"] = "automatic: kept whole in empty space on the page, or on a new page if it does not fit",
            });
    }

    private ToolOutcome DrawIllustration(JsonObject args)
    {
        if (args["strokes"] is not JsonArray strokes || !strokes.OfType<JsonObject>().Any(s => HasText(s, "d")))
            return ToolOutcome.Failure("The illustration needs a strokes array of SVG path data (field d) in a 400×400 box.");

        var pageId = PageFor(args);
        var id = Guid.NewGuid();
        var built = DrawingEngine.Illustration(Spec(args), id.ToString());
        if (built is null) return ToolOutcome.Failure("The illustration couldn't be drawn. Check that every stroke is valid SVG path data (field d) in a 400×400 box.");

        return Emit(
            DrawingOp("illustration", id, pageId, built),
            new JsonObject
            {
                ["illustration_id"] = id,
                ["page_id"] = pageId,
                ["strokes"] = strokes.Count,
                ["labels"] = args["labels"] is JsonArray l ? l.Count : 0,
                ["placement"] = "automatic: kept whole in empty space on the page, or on a new page if it does not fit",
            });
    }

    private ToolOutcome DrawSketchnote(JsonObject args)
    {
        if (args["sections"] is not JsonArray sections || !sections.OfType<JsonObject>().Any(s => HasText(s, "heading")))
            return ToolOutcome.Failure("The sketchnote needs a sections array with at least one section that has a heading.");

        var pageId = PageFor(args);
        var id = Guid.NewGuid();
        if (DrawingEngine.Sketchnote(Spec(args), id.ToString()) is not { Count: > 0 } rows)
            return ToolOutcome.Failure("The sketchnote couldn't be drawn. Give every section a heading and keep the texts short.");

        var op = new JsonObject
        {
            ["op"] = "drawing",
            ["kind"] = "sketchnote",
            ["id"] = id,
            ["pageId"] = pageId,
            ["rows"] = new JsonArray([.. rows.Select(row => (JsonNode)new JsonArray([.. row.Select(el => (JsonNode)el.ToJson())]))]),
        };
        return Emit(
            op,
            new JsonObject
            {
                ["sketchnote_id"] = id,
                ["page_id"] = pageId,
                ["sections"] = sections.Count,
                ["placement"] = "automatic: below the page's content, continuing onto new pages between rows of panels",
            });
    }

    /// <summary>The model's spec as written, minus the page it names.</summary>
    private static JsonObject Spec(JsonObject args)
    {
        var spec = (JsonObject)args.DeepClone();
        spec.Remove("page_id");
        return spec;
    }

    // A drawing goes to the browser already built (pen strokes, labels, notes), so the browser only places and sketches it.
    private static JsonObject DrawingOp(string kind, Guid id, Guid pageId, BuiltDrawing built) => new()
    {
        ["op"] = "drawing",
        ["kind"] = kind,
        ["id"] = id,
        ["pageId"] = pageId,
        ["variants"] = new JsonArray([.. built.Variants.Select(v => (JsonNode)new JsonArray([.. v.Select(el => (JsonNode)el.ToJson())]))]),
        ["trailing"] = new JsonArray([.. built.Trailing.Select(el => (JsonNode)el.ToJson())]),
    };

    /* -------------------------------- Data -------------------------------- */

    private Guid PageFor(JsonObject args) => Guid.TryParse(Str(args, "page_id"), out var id) && _pages.Contains(id) ? id : _currentPageId;

    private ToolOutcome Emit(JsonObject op, JsonObject result)
    {
        Ops.Add(op);
        return ToolOutcome.Success(result, op);
    }

    /// <summary>Full data for a new element of <paramref name="type"/>, with defaults for anything left out.</summary>
    private static JsonObject BuildData(string type, JsonObject c)
    {
        switch (type)
        {
            case "text":
            {
                var data = new JsonObject { ["text"] = Str(c, "text") ?? "", ["color"] = Pick(InkColors, Str(c, "color"), "ink"), ["size"] = Pick(Sizes, Str(c, "size"), "md") };
                if (Str(c, "font") is { } font) data["font"] = font;
                if (Str(c, "highlight") is { } mark) data["mark"] = mark;
                return data;
            }
            case "sticky":
            {
                var data = new JsonObject { ["text"] = Str(c, "text") ?? "", ["color"] = Pick(StickyColors, Str(c, "color"), "yellow") };
                if (Str(c, "font") is { } font) data["font"] = font;
                return data;
            }
            case "shape":
                return new JsonObject { ["kind"] = Str(c, "kind") ?? "rect", ["color"] = Pick(InkColors, Str(c, "color"), "ink"), ["stroke"] = 2, ["fill"] = Bool(c, "fill") ?? false };
            case "table":
                return new JsonObject { ["rows"] = c["rows"]?.DeepClone() ?? new JsonArray(new JsonArray("", ""), new JsonArray("", "")) };
            case "link":
                return new JsonObject { ["url"] = Str(c, "url") ?? "" };
            case "code":
                return new JsonObject { ["code"] = Str(c, "code") ?? "", ["language"] = CodeLanguage(Str(c, "language") ?? "typescript") };
            case "equation":
                return new JsonObject { ["latex"] = Str(c, "latex") ?? "" };
            default: // list
            {
                var items = ListItems(c["items"]);
                var anyChecked = (c["items"] as JsonArray)?.OfType<JsonObject>().Any(i => i["checked"] is not null) ?? false;
                var data = new JsonObject { ["style"] = Str(c, "style") ?? (anyChecked ? "check" : "bullet"), ["items"] = items };
                if (Str(c, "font") is { } font) data["font"] = font;
                if (Str(c, "list_color") is { } color) data["color"] = color;
                return data;
            }
        }
    }

    /// <summary>Only the fields the call set, shaped as element data for <paramref name="type"/>.</summary>
    private static JsonObject PatchData(string type, JsonObject c)
    {
        var p = new JsonObject();
        if (type is "text" or "sticky" && Str(c, "text") is { } text) p["text"] = text;
        if (Str(c, "color") is { } color)
        {
            if (type == "sticky") p["color"] = Pick(StickyColors, color, "yellow");
            else if (type is "text" or "shape") p["color"] = Pick(InkColors, color, "ink");
        }
        if (Str(c, "size") is { } size && type == "text") p["size"] = size;
        if (Str(c, "font") is { } font && type is "text" or "list" or "sticky") p["font"] = font;
        if (Str(c, "highlight") is { } mark && type == "text") p["mark"] = mark;
        if (Str(c, "list_color") is { } listColor && type == "list") p["color"] = listColor;
        if (type == "list")
        {
            if (Str(c, "style") is { } style) p["style"] = style;
            if (c["items"] is not null) p["items"] = ListItems(c["items"]);
        }
        if (c["rows"] is not null && type == "table") p["rows"] = c["rows"]!.DeepClone();
        if (type == "code")
        {
            if (Str(c, "code") is { } code) p["code"] = code;
            if (Str(c, "language") is { } language) p["language"] = CodeLanguage(language);
        }
        if (Str(c, "latex") is { } latex && type == "equation") p["latex"] = latex;
        if (type == "shape")
        {
            if (Str(c, "kind") is { } kind) p["kind"] = kind;
            if (Bool(c, "fill") is { } fill) p["fill"] = fill;
        }
        if (Str(c, "url") is { } url && type == "link") p["url"] = url;
        return p;
    }

    private static JsonArray ListItems(JsonNode? items)
    {
        var list = new JsonArray();
        if (items is not JsonArray array) return list;
        foreach (var item in array)
        {
            var entry = new JsonObject { ["id"] = Guid.NewGuid().ToString() };
            if (item is JsonValue v && v.TryGetValue<string>(out var s)) entry["text"] = s;
            else if (item is JsonObject o)
            {
                entry["text"] = Str(o, "text") ?? "";
                if (Bool(o, "checked") is { } isChecked) entry["checked"] = isChecked;
            }
            else continue;
            list.Add(entry);
        }
        return list;
    }

    /// <summary>The element data rules (sizes and allowed values); the problem to report, or null when it is fine.</summary>
    private static string? Check(string type, JsonObject data)
    {
        string? Text(string field, int max) => Str(data, field) is { } s && s.Length > max ? $"{field}: must be at most {max} characters." : null;
        string? OneOf(string field, string[] allowed) => Str(data, field) is { } s && !allowed.Contains(s) ? $"{field}: must be one of {string.Join(", ", allowed)}." : null;

        switch (type)
        {
            case "text":
                return Text("text", 20_000) ?? OneOf("color", InkColors) ?? OneOf("size", Sizes) ?? OneOf("font", Fonts) ?? OneOf("mark", MarkColors);
            case "sticky":
                return Text("text", 2_000) ?? OneOf("color", StickyColors) ?? OneOf("font", Fonts);
            case "shape":
                return OneOf("kind", ShapeKinds) ?? OneOf("color", InkColors);
            case "table":
                if (data["rows"] is not JsonArray rows || rows.Count is < 1 or > 60) return "rows: needs between 1 and 60 rows.";
                foreach (var row in rows)
                {
                    if (row is not JsonArray cells || cells.Count is < 1 or > 12) return "rows: each row needs between 1 and 12 cells.";
                    if (cells.Any(c => c is not JsonValue v || !v.TryGetValue<string>(out var s) || s.Length > 2_000)) return "rows: each cell must be text of at most 2000 characters.";
                }
                return null;
            case "link":
                return Uri.TryCreate(Str(data, "url"), UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https" ? null : "url: must be an http(s) address.";
            case "code":
                return Text("code", 50_000) ?? Text("language", 32);
            case "equation":
                return Text("latex", 5_000);
            case "list":
                if (data["items"] is not JsonArray items || items.Count is < 1 or > 200) return "items: needs between 1 and 200 items.";
                if (items.OfType<JsonObject>().Any(i => (Str(i, "text")?.Length ?? 0) > 2_000)) return "items: each item must be at most 2000 characters.";
                return OneOf("style", ListStyles) ?? OneOf("font", Fonts) ?? OneOf("color", InkColors);
            default:
                return null;
        }
    }

    private static JsonObject Place(JsonObject c)
    {
        var place = new JsonObject();
        foreach (var (key, min, max) in new[] { ("x", 0.0, 816.0), ("y", 0.0, 1056.0), ("w", -816.0, 816.0), ("h", -1056.0, 1056.0) })
        {
            if (c[key] is JsonValue v && v.TryGetValue<double>(out var n) && double.IsFinite(n)) place[key] = (long)Math.Round(Math.Clamp(n, min, max));
        }
        return place;
    }

    private static string CodeLanguage(string language)
    {
        var l = language.Trim().ToLowerInvariant();
        var mapped = LanguageAliases.GetValueOrDefault(l, l);
        return CodeLanguages.Contains(mapped) ? mapped : "markdown";
    }

    private static string Pick(string[] allowed, string? value, string fallback) => value is not null && allowed.Contains(value) ? value : fallback;

    private static string? Str(JsonNode? node, string name) => node?[name] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    private static bool HasText(JsonObject node, string name) => Str(node, name) is { Length: > 0 };

    private static bool? Bool(JsonNode? node, string name) => node?[name] is JsonValue v && v.TryGetValue<bool>(out var b) ? b : null;

    private static JsonObject? Parse(string json)
    {
        try
        {
            return JsonNode.Parse(json) as JsonObject;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
