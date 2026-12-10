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

    public static string EmailInvalid(string email) => $"\"{email}\" is not a valid email address.";
    public static string EmailAlreadyInvited(string email) => $"{email} is already invited to this notebook.";
}
