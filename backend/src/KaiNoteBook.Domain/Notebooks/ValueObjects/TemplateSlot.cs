namespace KaiNoteBook.Domain.Notebooks.ValueObjects;

/// <summary>
/// A user's change to one printed area of a page's template (a Brainstorm bubble, an Idea journal card):
/// the text shown in it instead of the template's default, whether it was removed from the page, and how far
/// it was dragged from where the template prints it. The template's design itself stays in the frontend;
/// the backend only keeps these edits.
/// </summary>
/// <param name="Label">Text shown instead of the template's default; null keeps the default, empty shows nothing.</param>
/// <param name="Hidden">Whether the area was removed from this page.</param>
/// <param name="OffsetX">Page pixels moved right (negative: left) from the template's own position.</param>
/// <param name="OffsetY">Page pixels moved down (negative: up) from the template's own position.</param>
public sealed record TemplateSlot(string? Label, bool Hidden, double OffsetX = 0, double OffsetY = 0);
