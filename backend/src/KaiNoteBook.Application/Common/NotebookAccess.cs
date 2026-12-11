using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Application.Common;

/// <summary>What someone may do with a notebook. Ranked view &lt; edit &lt; owner.</summary>
public enum NotebookRole
{
    View,
    Edit,
    Owner,
}

/// <summary>
/// Resolves what a user may do with a notebook — from (in order) ownership, an
/// email invite (<see cref="NotebookShare"/>), or the notebook's
/// <see cref="Notebook.LinkAccess"/> — and the strongest of those that apply.
/// Mirrors the old frontend's lib/notebooks/access.ts.
/// </summary>
public static class NotebookAccess
{
    /// <summary>Null when the user has no access at all.</summary>
    public static NotebookRole? Resolve(Notebook notebook, Guid userId, string? userEmail)
    {
        if (notebook.OwnerId == userId) return NotebookRole.Owner;

        NotebookRole? role = null;

        if (!string.IsNullOrWhiteSpace(userEmail))
        {
            var email = Email.Create(userEmail);
            var share = notebook.Shares.FirstOrDefault(s => s.Email == email);
            if (share is not null) role = share.Role == ShareRole.Edit ? NotebookRole.Edit : NotebookRole.View;
        }

        if (notebook.LinkAccess != LinkAccess.Restricted)
        {
            var linkRole = notebook.LinkAccess == LinkAccess.Edit ? NotebookRole.Edit : NotebookRole.View;
            if (role is null || linkRole > role) role = linkRole;
        }

        return role;
    }

    public static bool CanEdit(NotebookRole role) => role is NotebookRole.Owner or NotebookRole.Edit;
}
