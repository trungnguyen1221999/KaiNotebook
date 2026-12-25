using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Errors;

namespace KaiNoteBook.Domain.Notebooks.Entities;

/// <summary>
/// One item placed on a page: text, a sticky note, a shape, an image, a
/// table... Position is free-form — a page is a canvas, not a flowing
/// document. Ported from the `page_elements` table.
/// </summary>
public sealed class Element : AuditableEntity
{
    /// <summary>Discriminates which shape <see cref="DataJson"/> is in (text, sticky, image, table, ink...).</summary>
    public string Type { get; private set; }

    public double X { get; private set; }
    public double Y { get; private set; }
    public double Width { get; private set; }
    public double Height { get; private set; }

    /// <summary>Stacking order on the page; higher draws on top.</summary>
    public int ZIndex { get; private set; }

    /// <summary>
    /// Type-specific content, serialized as JSON. TODO: model each element
    /// type's own shape instead of a raw blob (see frontend/lib/notebooks/elements.ts).
    /// </summary>
    public string DataJson { get; private set; }

#pragma warning disable CS8618 // EF Core materializes entities through this constructor, then sets properties by reflection.
    private Element() { }
#pragma warning restore CS8618

    // internal: only code inside the Domain project may call this — from outside
    // (Application, Infrastructure), the only way to add an Element is Page.AddElement.
    // `id` lets the caller use an id already known on the client (same reasoning as Page.Create).
    internal static Element Create(string type, double x, double y, double width, double height, int zIndex, string dataJson, Guid? id = null)
    {
        if (string.IsNullOrWhiteSpace(type)) throw new DomainException(NotebookErrors.ElementTypeRequired);
        if (!IsValidSize(type.Trim(), width, height)) throw new DomainException(NotebookErrors.ElementSizeInvalid);

        var now = DateTimeOffset.UtcNow;
        return new Element
        {
            Id = id ?? Guid.NewGuid(),
            Type = type.Trim(),
            X = x,
            Y = y,
            Width = width,
            Height = height,
            ZIndex = zIndex,
            DataJson = dataJson,
            CreatedAt = now,
            UpdatedAt = now,
        };
    }

    // A shape can be a line or an arrow, whose width and height are the vector to its end point: it can point left or up (negative) or run
    // straight across (zero on one side), but it has to go somewhere. Everything else is a box and needs a real size.
    private static bool IsValidSize(string type, double width, double height)
    {
        if (!double.IsFinite(width) || !double.IsFinite(height)) return false;
        if (type == "shape") return width != 0 || height != 0;
        return width > 0 && height > 0;
    }

    public void MoveTo(double x, double y)
    {
        X = x;
        Y = y;
        Touch();
    }

    public void Resize(double width, double height)
    {
        Width = width;
        Height = height;
        Touch();
    }

    public void SetZIndex(int zIndex)
    {
        ZIndex = zIndex;
        Touch();
    }

    public void SetData(string dataJson)
    {
        DataJson = dataJson;
        Touch();
    }
}
