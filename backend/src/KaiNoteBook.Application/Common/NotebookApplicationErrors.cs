namespace KaiNoteBook.Application.Common;

/// <summary>
/// Error messages for Notebooks use cases that aren't Domain invariants (a
/// missing entity, a permission check) — Domain's own validation messages
/// live in <c>NotebookErrors</c> instead.
/// </summary>
public static class NotebookApplicationErrors
{
    public const string NotFound = "Notebook not found.";
    public const string OwnerOnly = "Only the notebook's owner can do this.";
    public const string NoEditAccess = "You don't have permission to edit this notebook.";
    public const string PageNotFound = "Page not found.";
}
