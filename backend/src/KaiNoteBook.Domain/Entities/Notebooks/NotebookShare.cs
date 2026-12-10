using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.ValueObjects;

namespace KaiNoteBook.Domain.Entities.Notebooks;

/// <summary>
/// A person invited to a notebook by email — keyed on email (not a user id)
/// so the invite works before that person has an account; they get access as
/// soon as they sign in with that address. Owned by <see cref="Notebook"/>
/// (a small collection, unlike <see cref="Page"/>/<see cref="Element"/>).
/// Ported from the `notebook_shares` table.
/// </summary>
public sealed class NotebookShare : AuditableEntity
{
    public Guid NotebookId { get; private set; }

    /// <summary>Lower-cased email of the invited person.</summary>
    public string Email { get; private set; }

    public ShareRole Role { get; private set; }

    /// <summary>The user who sent the invite; null if that user's account was later deleted.</summary>
    public Guid? InvitedBy { get; private set; }

#pragma warning disable CS8618 // EF Core materializes entities through this constructor, then sets properties by reflection.
    private NotebookShare() { }
#pragma warning restore CS8618

    // internal: only code inside the Domain project may call this — from outside
    // (Application, Infrastructure), the only way to create a share is Notebook.InviteByEmail.
    internal static NotebookShare Create(Guid notebookId, string email, ShareRole role, Guid? invitedBy)
    {
        if (string.IsNullOrWhiteSpace(email)) throw new DomainException(NotebookErrors.ShareEmailRequired);

        var now = DateTimeOffset.UtcNow;
        return new NotebookShare
        {
            Id = Guid.NewGuid(),
            NotebookId = notebookId,
            Email = email.Trim().ToLowerInvariant(),
            Role = role,
            InvitedBy = invitedBy,
            CreatedAt = now,
            UpdatedAt = now,
        };
    }

    public void ChangeRole(ShareRole role)
    {
        Role = role;
        Touch();
    }
}
