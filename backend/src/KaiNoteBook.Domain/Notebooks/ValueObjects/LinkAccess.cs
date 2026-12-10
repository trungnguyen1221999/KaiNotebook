namespace KaiNoteBook.Domain.Notebooks.ValueObjects;

/// <summary>
/// What anyone signed in with the notebook's share link may do. Ported from
/// the `link_access` column on `notebooks`.
/// </summary>
public enum LinkAccess
{
    /// <summary>Only the owner and people invited by email.</summary>
    Restricted,
    View,
    Edit,
}
