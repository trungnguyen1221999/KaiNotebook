using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>
/// Knows which emails should be auto-promoted to Admin on sign-in — the only
/// way to grant Admin in a Google-only auth model, since there's no way to
/// pre-create a row with a real Google id before that person has ever signed in.
/// </summary>
public interface IAdminEmailPolicy
{
    bool IsAdminEmail(Email email);
}
