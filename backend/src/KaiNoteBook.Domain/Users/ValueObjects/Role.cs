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
}
