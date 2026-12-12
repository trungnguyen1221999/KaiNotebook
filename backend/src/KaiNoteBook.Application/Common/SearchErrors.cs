namespace KaiNoteBook.Application.Common;

/// <summary>Messages for a search that failed. The AI reads them and tells the user in its own words.</summary>
public static class SearchErrors
{
    public const string Busy = "The search service is busy right now. Try again in a moment.";
    public const string Unavailable = "The search service is unavailable right now.";
    public const string QuotaUsedUp = "The search service has reached its usage limit.";
    public const string Rejected = "The search API key was rejected. Check the key in the backend settings.";
}
