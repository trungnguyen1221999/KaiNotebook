using System.Text.Json.Serialization;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Errors;

namespace KaiNoteBook.Domain.Notebooks.ValueObjects;

/// <summary>
/// A user's change to one printed area of a page's template (a Brainstorm bubble, an Idea journal card):
/// the text shown in it instead of the template's default, whether it was removed from the page, and how far
/// it was dragged from where the template prints it. The template's design itself stays in the frontend;
/// the backend only keeps these edits. Made through <see cref="Create"/>, which refuses an invalid one.
/// </summary>
public sealed record TemplateSlot
{
    public const int MaxLabelLength = 80;

    /// <summary>How far an area may be dragged from its printed spot, in page pixels (a page is 816×1056).</summary>
    public const double MaxOffset = 2000;

    /// <summary>Text shown instead of the template's default; null keeps the default, empty shows nothing.</summary>
    public string? Label { get; }

    /// <summary>Whether the area was removed from this page.</summary>
    public bool Hidden { get; }

    /// <summary>Page pixels moved right (negative: left) from the template's own position.</summary>
    public double OffsetX { get; }

    /// <summary>Page pixels moved down (negative: up) from the template's own position.</summary>
    public double OffsetY { get; }

    /// <summary>Whether this is the template's own design, with no change at all (so there is nothing to keep).</summary>
    [JsonIgnore]
    public bool IsDefault => Label is null && !Hidden && OffsetX == 0 && OffsetY == 0;

    // Private: every TemplateSlot must go through Create. The JSON the page's edits are stored as reads back through this constructor.
    [JsonConstructor]
    private TemplateSlot(string? label, bool hidden, double offsetX, double offsetY)
    {
        Label = label;
        Hidden = hidden;
        OffsetX = offsetX;
        OffsetY = offsetY;
    }

    public static TemplateSlot Create(string? label, bool hidden, double offsetX = 0, double offsetY = 0)
    {
        label = label?.Trim();
        if (label is { Length: > MaxLabelLength }) throw new DomainException(NotebookErrors.SlotLabelTooLong);
        if (!double.IsFinite(offsetX) || !double.IsFinite(offsetY) || Math.Abs(offsetX) > MaxOffset || Math.Abs(offsetY) > MaxOffset)
            throw new DomainException(NotebookErrors.SlotOffsetInvalid);

        return new TemplateSlot(label, hidden, offsetX, offsetY);
    }
}
