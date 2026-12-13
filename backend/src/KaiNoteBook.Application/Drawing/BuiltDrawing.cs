using System.Text.Json.Nodes;

namespace KaiNoteBook.Application.Drawing;

/// <summary>One element of a drawing (a pen stroke, a label, a note), positioned from the drawing's own top-left corner.</summary>
public sealed record DrawnElement(Guid Id, string Type, double X, double Y, double Width, double Height, int ZIndex, JsonObject Data)
{
    /// <summary>The element as the browser's page model names it (<c>w</c>/<c>h</c>/<c>z</c>); the page it belongs to is set where it is placed.</summary>
    public JsonObject ToJson() => new()
    {
        ["id"] = Id.ToString(),
        ["pageId"] = "",
        ["type"] = Type,
        ["x"] = X,
        ["y"] = Y,
        ["w"] = Width,
        ["h"] = Height,
        ["z"] = ZIndex,
        ["data"] = Data.DeepClone(),
    };

    public static DrawnElement? FromJson(JsonNode? node)
    {
        if (node is not JsonObject el || !Guid.TryParse((string?)el["id"], out var id) || (string?)el["type"] is not { } type || el["data"] is not JsonObject data) return null;
        return new DrawnElement(id, type, (double?)el["x"] ?? 0, (double?)el["y"] ?? 0, (double?)el["w"] ?? 0, (double?)el["h"] ?? 0, (int?)el["z"] ?? 0, (JsonObject)data.DeepClone());
    }

    public static List<DrawnElement> ListFromJson(JsonNode? node) =>
        [.. (node as JsonArray ?? []).Select(FromJson).OfType<DrawnElement>()];
}

/// <summary>
/// A built diagram or illustration: <paramref name="Variants"/> are arrangements of the whole block, most compact first
/// (the first that fits is placed); <paramref name="Trailing"/> are notes too long to share a page with the drawing, which
/// flow after it like ordinary text.
/// </summary>
public sealed record BuiltDrawing(IReadOnlyList<IReadOnlyList<DrawnElement>> Variants, IReadOnlyList<DrawnElement> Trailing);
