namespace KaiNoteBook.Domain.Notebooks.Errors;

/// <summary>
/// Error messages for the Notebooks module (Notebook, Page, Element,
/// NotebookShare, Cover), centralized so wording only needs to change here.
/// </summary>
public static class NotebookErrors
{
    public const string TitleRequired = "A notebook needs a title.";
    public const string PagePositionNegative = "A page's position can't be negative.";
    public const string ElementTypeRequired = "An element needs a type.";
    public const string ElementSizeInvalid = "An element needs a positive width and height.";
    public const string CoverImageKeyRequired = "A custom cover image needs a key.";
    public const string SlotKeyInvalid = "That part of the page can't be customised.";
    public const string SlotLabelTooLong = "Keep the text under 80 characters.";
    public const string SlotOffsetInvalid = "That position is outside the page.";
    public const string TooManySlots = "This page has too many customised parts.";
    public const string TemplateUnknown = "That template doesn't exist.";

    public static string EmailAlreadyInvited(string email) => $"{email} is already invited to this notebook.";
}
