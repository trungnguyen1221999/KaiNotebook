namespace KaiNoteBook.Application.Common;

/// <summary>Messages for requests refused because a client is going too fast, safe to show the user.</summary>
public static class RateLimitErrors
{
    public const string TooManyGuests = "Too many guest accounts were created from your network. Try again later, or sign in with Google.";
}
