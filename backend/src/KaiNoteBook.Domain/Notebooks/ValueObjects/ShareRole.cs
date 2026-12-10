namespace KaiNoteBook.Domain.Notebooks.ValueObjects;

/// <summary>
/// What an invited person may do with a shared notebook. Narrower than
/// <see cref="LinkAccess"/> (no "Restricted" — a row here already means
/// someone was actively invited). Ported from the `role` column on
/// `notebook_shares`.
/// </summary>
public enum ShareRole
{
    View,
    Edit,
}
