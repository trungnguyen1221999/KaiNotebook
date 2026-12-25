namespace KaiNoteBook.Domain.Users.ValueObjects;

/// <summary>
/// App-wide authorization level — independent of <see cref="AccountType"/>
/// (how someone signed in) and independent of a notebook's <c>ShareRole</c>
/// (per-notebook View/Edit access). A guest is always <see cref="Member"/>;
/// nothing promotes a guest straight to <see cref="Admin"/>.
/// </summary>
public enum Role
{
    Member,
    Admin,

    /// <summary>A short-lived account for trying the admin site: it can look at everything (with emails and keys hidden) and make its own things, but not touch other people's data.</summary>
    DemoAdmin,

    /// <summary>The account that owns the sample notebooks the app provides. Nobody signs in as it, and it is left out of every count and list.</summary>
    System,
}
