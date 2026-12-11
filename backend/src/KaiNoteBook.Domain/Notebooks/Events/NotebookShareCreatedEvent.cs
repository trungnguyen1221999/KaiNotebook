using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Domain.Notebooks.Events;

/// <summary>
/// Raised when someone is invited to a notebook by email, so an invite email
/// can be sent to them (mirrors the invite email the previous Next.js
/// implementation sent in frontend/lib/notebooks/share-actions.ts).
/// </summary>
public sealed record NotebookShareCreatedEvent(
    Guid ShareId,
    Guid NotebookId,
    string NotebookTitle,
    string NotebookEmoji,
    Email Email,
    ShareRole Role,
    Guid? InvitedBy,
    bool NotifyInvitee,
    string? Message) : IDomainEvent
{
    public Guid Id { get; } = Guid.NewGuid();
    public DateTimeOffset OccurredOn { get; } = DateTimeOffset.UtcNow;
}
