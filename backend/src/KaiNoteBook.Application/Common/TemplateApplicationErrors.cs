namespace KaiNoteBook.Application.Common;

/// <summary>Messages for admin-made page templates that aren't Domain invariants, safe to show.</summary>
public static class TemplateApplicationErrors
{
    public const string NotFound = "Template not found.";
    public const string NotAvailable = "That template isn't available.";
    public const string BuiltIn = "A template the app started with can't be deleted. Stop offering it instead, so nobody new can pick it and the pages that use it keep working.";

    public static string InUse(int notebooks, int pages) =>
        $"This template is still used by {notebooks} {(notebooks == 1 ? "notebook" : "notebooks")} and {pages} {(pages == 1 ? "page" : "pages")}. Unpublish it instead, so nobody new can pick it and the pages that use it keep working.";
}
