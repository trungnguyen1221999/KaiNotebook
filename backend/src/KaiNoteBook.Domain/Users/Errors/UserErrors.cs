namespace KaiNoteBook.Domain.Users.Errors;

/// <summary>Error messages for the Users module, centralized so wording only needs to change here.</summary>
public static class UserErrors
{
    public const string GoogleIdRequired = "A Google account needs a Google id.";
    public const string OnlyGuestsCanUpgrade = "Only a guest account can be upgraded to a Google account.";
    public const string OnlyGoogleAccountsHaveProfile = "Only a Google account has a Google profile to update.";
}
