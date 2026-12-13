using System.Text.Json.Nodes;
using KaiNoteBook.Application.Drawing;

namespace KaiNoteBook.Application.Scheduling;

/// <summary>One element placed by <see cref="FlowLayout"/>.</summary>
public sealed record PlacedElement(Guid Id, string Type, double X, double Y, double Width, double Height, int ZIndex, string DataJson);

/// <summary>The elements of one page, in the order they were placed.</summary>
public sealed record PlacedPage(List<PlacedElement> Elements);

/// <summary>
/// Lays out what the AI wrote when nobody is there to place it: elements flow top to bottom in the order they were
/// added, and a new page starts when the next one would not fit. Heights are estimates (the browser grows an element to
/// fit its content), so a generous gap is kept between them. Drawings are built by <see cref="DrawingEngine"/> and placed whole.
/// </summary>
public static class FlowLayout
{
    public const double PageWidth = 816;
    public const double PageHeight = 1056;
    private const double Margin = 40;
    private const double Gap = 16;
    private const double ContentHeight = PageHeight - 2 * Margin;

    private sealed class Draft
    {
        public Guid Id { get; init; }
        public string Type { get; init; } = "";
        public JsonObject Data { get; set; } = [];
        public bool BreakBefore { get; init; }

        /// <summary>For a drawing: arrangements of the whole block (the first that fits is placed), in the drawing's own coordinates.</summary>
        public IReadOnlyList<IReadOnlyList<DrawnElement>>? Variants { get; init; }
    }

    private static readonly Dictionary<string, (double Scale, double Char, double Leading)> Fonts = new()
    {
        ["hand"] = (1.3, 0.42, 1.25),
        ["print"] = (1.08, 0.47, 1.3),
        ["sans"] = (1.0, 0.5, 1.375),
        ["serif"] = (1.02, 0.5, 1.4),
        ["mono"] = (0.92, 0.6, 1.45),
    };

    /// <summary>Turns the AI's add/update/delete/create_page ops into pages of placed elements. There is always at least one page.</summary>
    public static IReadOnlyList<PlacedPage> Compose(IEnumerable<JsonObject> ops)
    {
        var drafts = new List<Draft>();
        var breakNext = false;

        foreach (var op in ops)
        {
            switch ((string?)op["op"])
            {
                case "add":
                    if (GuidOf(op["id"]) is { } id && op["element"] is JsonObject element && (string?)element["type"] is { } type && element["data"] is JsonObject data)
                    {
                        drafts.Add(new Draft { Id = id, Type = type, Data = (JsonObject)data.DeepClone(), BreakBefore = breakNext });
                        breakNext = false;
                    }
                    break;
                case "update":
                    if (GuidOf(op["id"]) is { } updated && drafts.FirstOrDefault(d => d.Id == updated) is { } draft && op["data"] is JsonObject patch)
                    {
                        foreach (var (key, value) in patch) draft.Data[key] = value?.DeepClone();
                    }
                    break;
                case "delete":
                    if (GuidOf(op["id"]) is { } deleted) drafts.RemoveAll(d => d.Id == deleted);
                    break;
                case "diagram":
                case "illustration":
                case "sketchnote":
                    if (AddDrawing(drafts, op, breakNext)) breakNext = false;
                    break;
                case "create_page":
                    breakNext = true;
                    break;
            }
        }

        var pages = new List<PlacedPage> { new([]) };
        var y = Margin;
        var z = 0;
        foreach (var draft in drafts)
        {
            if (draft.BreakBefore && pages[^1].Elements.Count > 0) NewPage(pages, ref y);

            if (draft.Variants is not null)
            {
                PlaceDrawing(draft.Variants, pages, ref y, ref z);
                continue;
            }

            foreach (var piece in Split(draft))
            {
                var width = WidthOf(piece.Type, piece.Data);
                var height = Math.Min(HeightOf(piece.Type, piece.Data, width), ContentHeight);
                if (y + height > PageHeight - Margin && pages[^1].Elements.Count > 0) NewPage(pages, ref y);

                pages[^1].Elements.Add(new PlacedElement(piece.Id, piece.Type, Margin, y, width, height, z++, piece.Data.ToJsonString()));
                y += height + Gap;
            }
        }

        return pages;
    }

    private static void NewPage(List<PlacedPage> pages, ref double y)
    {
        pages.Add(new PlacedPage([]));
        y = Margin;
    }

    /// <summary>Builds a drawing op into blocks: a diagram's or illustration's notes that don't fit beside it flow after it as text, a sketchnote is a block per row of panels.</summary>
    private static bool AddDrawing(List<Draft> drafts, JsonObject op, bool breakBefore)
    {
        var kind = (string?)op["op"]!;
        if (GuidOf(op["id"]) is not { } id || op[kind] is not { } spec) return false;

        if (kind == "sketchnote")
        {
            if (DrawingEngine.Sketchnote(spec, id.ToString()) is not { Count: > 0 } rows) return false;
            for (var i = 0; i < rows.Count; i++) drafts.Add(new Draft { Id = Guid.NewGuid(), Variants = [rows[i]], BreakBefore = breakBefore && i == 0 });
            return true;
        }

        var built = kind == "diagram" ? DrawingEngine.Diagram(spec, id.ToString()) : DrawingEngine.Illustration(spec, id.ToString());
        if (built is null) return false;

        drafts.Add(new Draft { Id = id, Variants = built.Variants, BreakBefore = breakBefore });
        foreach (var note in built.Trailing) drafts.Add(new Draft { Id = note.Id, Type = note.Type, Data = (JsonObject)note.Data.DeepClone() });
        return true;
    }

    /// <summary>Puts a drawing on the page whole: the most compact arrangement that fits the space left, else on a fresh page.</summary>
    private static void PlaceDrawing(IReadOnlyList<IReadOnlyList<DrawnElement>> variants, List<PlacedPage> pages, ref double y, ref int z)
    {
        var boxes = variants.Select(Bounds).ToList();
        var left = PageHeight - Margin - y;
        var pick = boxes.FindIndex(b => b.Height <= left);
        if (pick < 0)
        {
            if (pages[^1].Elements.Count > 0) NewPage(pages, ref y);
            pick = boxes.FindIndex(b => b.Height <= ContentHeight);
            if (pick < 0) pick = boxes.IndexOf(boxes.MinBy(b => b.Height));
        }

        var (minX, minY, _, height) = boxes[pick];
        foreach (var el in variants[pick].OrderBy(e => e.ZIndex))
            pages[^1].Elements.Add(new PlacedElement(el.Id, el.Type, el.X - minX + Margin, el.Y - minY + y, Math.Max(1, el.Width), Math.Max(1, el.Height), z++, el.Data.ToJsonString()));
        y += height + Gap;
    }

    private static (double MinX, double MinY, double Width, double Height) Bounds(IReadOnlyList<DrawnElement> elements)
    {
        if (elements.Count == 0) return (0, 0, 0, 0);
        var minX = elements.Min(e => e.X);
        var minY = elements.Min(e => e.Y);
        return (minX, minY, elements.Max(e => e.X + e.Width) - minX, elements.Max(e => e.Y + e.Height) - minY);
    }

    /// <summary>A text or list too long for one page continues on the next, in pieces that each fit.</summary>
    private static IEnumerable<Draft> Split(Draft draft)
    {
        var width = WidthOf(draft.Type, draft.Data);
        if (HeightOf(draft.Type, draft.Data, width) <= ContentHeight)
        {
            yield return draft;
            yield break;
        }

        if (draft.Type == "text" && draft.Data["text"]?.GetValue<string>() is { } text)
        {
            var piece = new List<string>();
            var first = true;
            foreach (var line in text.Split('\n'))
            {
                piece.Add(line);
                var candidate = Clone(draft, string.Join("\n", piece), first);
                if (HeightOf("text", candidate.Data, width) > ContentHeight * 0.9 && piece.Count > 1)
                {
                    piece.RemoveAt(piece.Count - 1);
                    yield return Clone(draft, string.Join("\n", piece), first);
                    first = false;
                    piece = [line];
                }
            }

            if (piece.Count > 0) yield return Clone(draft, string.Join("\n", piece), first);
        }
        else if (draft.Type == "list" && draft.Data["items"] is JsonArray items)
        {
            var piece = new JsonArray();
            var first = true;
            foreach (var item in items)
            {
                piece.Add(item?.DeepClone());
                var candidate = new JsonObject { ["style"] = draft.Data["style"]?.DeepClone(), ["items"] = piece.DeepClone(), ["font"] = draft.Data["font"]?.DeepClone() };
                if (HeightOf("list", candidate, width) > ContentHeight * 0.9 && piece.Count > 1)
                {
                    var last = piece[^1];
                    piece.RemoveAt(piece.Count - 1);
                    yield return CloneList(draft, piece, first);
                    first = false;
                    piece = [last];
                }
            }

            if (piece.Count > 0) yield return CloneList(draft, piece, first);
        }
        else
        {
            yield return draft;
        }
    }

    private static Draft Clone(Draft draft, string text, bool first)
    {
        var data = (JsonObject)draft.Data.DeepClone();
        data["text"] = text;
        return new Draft { Id = first ? draft.Id : Guid.NewGuid(), Type = draft.Type, Data = data };
    }

    private static Draft CloneList(Draft draft, JsonArray items, bool first)
    {
        var data = (JsonObject)draft.Data.DeepClone();
        data["items"] = items.DeepClone();
        return new Draft { Id = first ? draft.Id : Guid.NewGuid(), Type = draft.Type, Data = data };
    }

    /* -------------------------------- Sizes -------------------------------- */

    private static double WidthOf(string type, JsonObject data) => type switch
    {
        "text" => (string?)data["size"] == "lg" ? 640 : 600,
        "list" => 520,
        "table" => Math.Min(720, Math.Max(320, ((data["rows"] as JsonArray)?.FirstOrDefault() as JsonArray)?.Count * 150 ?? 320)),
        "code" => 620,
        "equation" => 460,
        "sticky" => (Str(data, "text")?.Length ?? 0) > 160 ? 260 : 220,
        "shape" => 180,
        "link" => 380,
        _ => 300,
    };

    private static double HeightOf(string type, JsonObject data, double width)
    {
        switch (type)
        {
            case "text":
            {
                var (scale, glyph, leading) = FontOf(data);
                var size = (string?)data["size"] switch { "sm" => 14, "lg" => 28, _ => 18 };
                var px = size * scale;
                return Math.Ceiling(WrapLines(Str(data, "text") ?? "", width, px * glyph / 0.5) * px * leading + 8);
            }
            case "list":
            {
                var (scale, glyph, leading) = FontOf(data);
                var px = 16 * scale;
                var line = Math.Round(Math.Max(24, px * leading));
                var items = (data["items"] as JsonArray)?.OfType<JsonObject>().ToList() ?? [];
                var total = items.Sum(i => WrapLines(Str(i, "text") ?? "", width - 36, px * glyph / 0.5) * line);
                return total + Math.Max(0, items.Count - 1) * 6 + 8;
            }
            case "table":
            {
                var rows = (data["rows"] as JsonArray)?.OfType<JsonArray>().ToList() ?? [];
                var columnWidth = width / Math.Max(1, rows.FirstOrDefault()?.Count ?? 1);
                return rows.Sum(r => Math.Max(1, r.Select(c => WrapLines(c?.GetValue<string>() ?? "", columnWidth, 14)).DefaultIfEmpty(1).Max()) * 19 + 17) + 2;
            }
            case "code":
                return (Str(data, "code") ?? "").Split('\n').Length * 21 + 52;
            case "equation":
                return 64 + ((Str(data, "latex") ?? "").Split("\\\\").Length - 1) * 30;
            case "sticky":
            {
                var (scale, glyph, _) = FontOf(data);
                var px = 17 * scale;
                var lines = WrapLines(Str(data, "text") ?? "", width - 32, px * glyph / 0.5);
                return Math.Max(200, Math.Ceiling(lines * px * 1.375 + 40));
            }
            case "shape":
                return 120;
            case "link":
                return 300;
            default:
                return 120;
        }
    }

    private static (double Scale, double Char, double Leading) FontOf(JsonObject data) =>
        Str(data, "font") is { } font && Fonts.TryGetValue(font, out var meta) ? meta : Fonts["print"];

    private static int WrapLines(string text, double width, double wrapSize)
    {
        var perLine = Math.Max(8, (int)Math.Floor((width - 12) / (wrapSize * 0.5)));
        return text.Split('\n').Sum(line => Math.Max(1, (int)Math.Ceiling(line.Length / (double)perLine)));
    }

    private static string? Str(JsonNode? node, string name) => node?[name] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    /// <summary>An id as the workspace wrote it (a Guid value) or as it reads after a round trip (a string).</summary>
    private static Guid? GuidOf(JsonNode? node)
    {
        if (node is not JsonValue v) return null;
        if (v.TryGetValue<Guid>(out var guid)) return guid;
        return v.TryGetValue<string>(out var text) && Guid.TryParse(text, out guid) ? guid : null;
    }
}
