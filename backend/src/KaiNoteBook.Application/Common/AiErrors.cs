namespace KaiNoteBook.Application.Common;

/// <summary>Error messages for AI features, safe to show the user as they are.</summary>
public static class AiErrors
{
    public const string NotConfigured = "AI is not configured.";
    public const string Busy = "Too many requests right now. Wait a moment and try again.";
    public const string Rejected = "The AI API key was rejected. Check the key in the backend settings.";
    public const string CreditsUsedUp = "AI credits are used up. Add credits to keep using AI.";
    public const string Unavailable = "Something went wrong while talking to the model.";
    public const string NothingReturned = "The model returned no answer.";
    public const string SelectionInvalid = "That selection couldn't be read.";
    public const string ChatInvalid = "That message couldn't be read.";
}
