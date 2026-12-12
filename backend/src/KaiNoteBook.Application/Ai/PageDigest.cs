using System.Text.Json;
using System.Text.Json.Nodes;
using KaiNoteBook.Domain.Notebooks.Entities;

namespace KaiNoteBook.Application.Ai;

/// <summary>
/// What the AI is told about a page: a readable digest of its content, and the elements as JSON. Built from the
/// stored elements, so the AI always sees what the backend has — not whatever a browser says is on the page.
/// </summary>
public static class PageDigest
{
    /// <summary>Most elements (other than ink) listed in full; the rest only count in the digest.</summary>
    private const int MaxDetailed = 400;
    private const int MaxInkBoxes = 150;

    private static readonly JsonSerializerOptions Compact = new(JsonSerializerDefaults.Web);

    /// <summary>A short digest of a page: content in reading order, with ink and shapes counted rather than listed.</summary>
    public static string Summarize(IEnumerable<Element> elements, int limit = 280)
    {
        var lines = new List<string>();
        int ink = 0, shapes = 0;
        foreach (var el in elements.OrderBy(e => e, ReadingOrder.Instance))
        {
            if (el.Type == "ink") ink++;
            else if (el.Type == "shape") shapes++;
            else lines.Add($"- {Describe(el, limit)}");
        }
        if (shapes > 0) lines.Add($"- {shapes} shape{(shapes == 1 ? "" : "s")} (boxes, lines or arrows)");
        if (ink > 0) lines.Add($"- {ink} handwritten ink stroke{(ink == 1 ? "" : "s")} (drawing or handwriting; not readable as text)");
        return string.Join("\n", lines);
    }

    /// <summary>One line per other page, so the AI knows what the rest of the notebook holds.</summary>
    public static string SummarizeBriefly(IEnumerable<Element> elements)
    {
        var text = OneLine(Summarize(elements, 80));
        return Clip(text.Length == 0 ? "empty" : text, 400);
    }

    /// <summary>
    /// A rough free area for the AI to aim at: the band below the content (the browser measures real heights when it places things).
    /// </summary>
    public static string FreeAreas(IEnumerable<Element> elements)
    {
        const double pageWidth = 816, pageHeight = 1056, gap = 16, minHeight = 60;
        var bottom = elements.Select(e => Math.Max(e.Y, e.Y + e.Height)).DefaultIfEmpty(0).Max();
        var top = bottom == 0 ? 0 : Math.Round(bottom + gap);
        return pageHeight - top >= minHeight ? $"(0,{top}) {pageWidth}×{pageHeight - top}" : "none — the page is full";
    }

    /// <summary>The page's elements as the AI reads them: id, type, box and content (ink only as boxes).</summary>
    public static string ElementsJson(IReadOnlyCollection<Element> elements)
    {
        var chosen = elements.Where(e => e.Type != "ink").Take(MaxDetailed).Concat(elements.Where(e => e.Type == "ink").Take(MaxInkBoxes));
        var list = chosen.Select(el =>
        {
            var b = Bounds(el);
            return new JsonObject
            {
                ["id"] = el.Id,
                ["type"] = el.Type,
                ["x"] = Math.Round(b.X),
                ["y"] = Math.Round(b.Y),
                ["w"] = Math.Round(b.W),
                ["h"] = Math.Round(b.H),
                ["data"] = DataFor(el),
            };
        });
        var array = new JsonArray();
        foreach (var item in list)
        {
            if (item["data"] is null) item.Remove("data");
            array.Add(item);
        }
        return array.ToJsonString(Compact);
    }

    /// <summary>One readable line for an element, used in summaries.</summary>
    public static string Describe(Element el, int limit = 280)
    {
        var data = Parse(el.DataJson);
        switch (el.Type)
        {
            case "text":
                return $"Text{(Str(data, "size") == "lg" ? " (title)" : "")}: \"{Clip(OneLine(Str(data, "text")), limit)}\"";
            case "sticky":
                return $"Sticky note: \"{Clip(OneLine(Str(data, "text")), limit)}\"";
            case "list":
            {
                var style = Str(data, "style");
                var items = Items(data).Select(i => $"{(style == "check" ? (i.Checked ? "[x] " : "[ ] ") : "")}{OneLine(i.Text)}");
                var label = style == "check" ? "Checklist" : style == "number" ? "Numbered list" : "List";
                return $"{label}: {Clip(string.Join("; ", items), limit)}";
            }
            case "table":
            {
                var rows = Rows(data);
                var preview = string.Join(" / ", rows.Take(4).Select(r => string.Join(" | ", r)));
                return $"Table {rows.Count}×{(rows.Count > 0 ? rows[0].Count : 0)}: {Clip(preview, limit)}";
            }
            case "code":
            {
                var code = Str(data, "code");
                return $"Code ({Str(data, "language")}, {code.Split('\n').Length} lines): {Clip(OneLine(code), limit)}";
            }
            case "equation":
                return $"Equation: {Clip(Str(data, "latex"), limit)}";
            case "link":
            {
                var title = data?["preview"] is JsonObject preview ? Str(preview, "title") : "";
                return $"Link: {(title.Length > 0 ? $"{title} — " : "")}{Str(data, "url")}";
            }
            case "image":
                return $"Image: {Str(data, "name")}";
            case "file":
                return $"File: {Str(data, "name")}";
            case "shape":
                return $"Shape: {Str(data, "kind")}";
            default:
                return "Ink stroke";
        }
    }

    // The data the AI may read: authored types in full (long code clipped), uploads by name only, ink and the rest nothing.
    private static JsonNode? DataFor(Element el)
    {
        var data = Parse(el.DataJson);
        switch (el.Type)
        {
            case "text" or "sticky" or "shape" or "table" or "equation" or "list":
                return data?.DeepClone();
            case "code":
                if (data is null) return null;
                var clone = data.DeepClone();
                clone["code"] = Clip(Str(data, "code"), 6_000);
                return clone;
            case "link":
                return new JsonObject { ["url"] = Str(data, "url"), ["title"] = data?["preview"] is JsonObject p ? Str(p, "title") : null };
            case "image" or "file":
                return new JsonObject { ["name"] = Str(data, "name") };
            default:
                return null;
        }
    }

    /// <summary>Axis-aligned box of an element; line shapes store an offset in w/h that may be negative.</summary>
    private static (double X, double Y, double W, double H) Bounds(Element el) =>
        (Math.Min(el.X, el.X + el.Width), Math.Min(el.Y, el.Y + el.Height), Math.Abs(el.Width), Math.Abs(el.Height));

    /// <summary>Reading order: top to bottom, then left to right.</summary>
    private sealed class ReadingOrder : IComparer<Element>
    {
        public static readonly ReadingOrder Instance = new();

        public int Compare(Element? a, Element? b)
        {
            var ba = Bounds(a!);
            var bb = Bounds(b!);
            return Math.Abs(ba.Y - bb.Y) > 24 ? ba.Y.CompareTo(bb.Y) : ba.X.CompareTo(bb.X);
        }
    }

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

    private static string Str(JsonNode? node, string name) => node?[name] is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";

    private static List<(string Text, bool Checked)> Items(JsonObject? data) =>
        data?["items"] is JsonArray items
            ? [.. items.OfType<JsonObject>().Select(i => (Str(i, "text"), i["checked"] is JsonValue c && c.TryGetValue<bool>(out var ok) && ok))]
            : [];

    private static List<List<string>> Rows(JsonObject? data) =>
        data?["rows"] is JsonArray rows
            ? [.. rows.OfType<JsonArray>().Select(r => r.Select(c => c is JsonValue v && v.TryGetValue<string>(out var s) ? s : "").ToList())]
            : [];

    private static string OneLine(string s) => string.Join(' ', s.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    private static string Clip(string s, int n) => s.Length > n ? $"{s[..n]}…" : s;
}
