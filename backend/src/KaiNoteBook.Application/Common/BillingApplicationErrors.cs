namespace KaiNoteBook.Application.Common;

/// <summary>Messages for what a plan doesn't allow, safe to show the user.</summary>
public static class BillingApplicationErrors
{
    public const string GoogleRequired = "Sign in with Google to use AI.";
    public const string AiLimitReached = "You've used all your AI uses for this period. Upgrade for unlimited AI.";
    public const string NotebookLimitReached = "You've reached your plan's notebook limit. Upgrade for unlimited notebooks.";
    public const string TaskLimitReached = "You've reached your plan's limit of scheduled tasks. Delete one or upgrade for more.";
    public const string TooManyTasks = "You have more scheduled tasks than your plan includes. Delete some or upgrade to run them.";

    /// <summary>Whether this is a plan limit (the caller can upgrade) rather than another problem.</summary>
    public static bool IsLimit(string? error) =>
        error is AiLimitReached or NotebookLimitReached or TaskLimitReached or TooManyTasks;
}
