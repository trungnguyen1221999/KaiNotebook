using System.Text.Json.Nodes;

namespace KaiNoteBook.Application.Drawing;

/// <summary>One element of a drawing (a pen stroke, a label, a note), positioned from the drawing's own top-left corner.</summary>
public sealed record DrawnElement(Guid Id, string Type, double X, double Y, double Width, double Height, int ZIndex, JsonObject Data);

/// <summary>
/// A built diagram or illustration: <paramref name="Variants"/> are arrangements of the whole block, most compact first
/// (the first that fits is placed); <paramref name="Trailing"/> are notes too long to share a page with the drawing, which
/// flow after it like ordinary text.
/// </summary>
public sealed record BuiltDrawing(IReadOnlyList<IReadOnlyList<DrawnElement>> Variants, IReadOnlyList<DrawnElement> Trailing);
