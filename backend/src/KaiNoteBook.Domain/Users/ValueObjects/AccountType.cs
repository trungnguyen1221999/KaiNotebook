namespace KaiNoteBook.Domain.Users.ValueObjects;

/// <summary>How a user signed in — determines which profile fields are populated.</summary>
public enum AccountType
{
    /// <summary>Signed in with Google; has <c>GoogleId</c>/<c>Email</c>, no <c>GuestToken</c>.</summary>
    Google,

    /// <summary>No account at all; has a <c>GuestToken</c> so the browser can reclaim it later, no <c>GoogleId</c>/<c>Email</c>.</summary>
    Guest,
}
