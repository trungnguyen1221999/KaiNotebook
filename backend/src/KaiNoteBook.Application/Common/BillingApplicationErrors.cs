namespace KaiNoteBook.Application.Common;

/// <summary>Messages for what a plan doesn't allow, safe to show the user.</summary>
public static class BillingApplicationErrors
{
    public const string GoogleRequired = "Sign in with Google to use AI.";
    public const string AiLimitReached = "You've used all your AI uses for this period. Upgrade for unlimited AI.";
    public const string NotebookLimitReached = "You've reached your plan's notebook limit. Upgrade for unlimited notebooks.";
    public const string TaskRunLimitReached = "You've used all your scheduled runs for this period. Upgrade for more, or wait until they reset.";

    /// <summary>Not a plan limit: the same cap applies to everyone, so upgrading doesn't lift it.</summary>
    public const string TaskCapReached = "You've reached the most scheduled tasks one account can have. Delete one to make another.";

    /// <summary>Whether this is a plan limit (the caller can upgrade) rather than another problem.</summary>
    public static bool IsLimit(string? error) =>
        error is AiLimitReached or NotebookLimitReached or TaskRunLimitReached;
}
