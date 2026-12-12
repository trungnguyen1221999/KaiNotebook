using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Domain.Notebooks.Events;

/// <summary>
/// Raised when a notebook is deleted, so the files it owned in storage (its custom cover and
/// everything uploaded into it) can be cleaned up. Carries what a handler needs, since the
/// notebook itself is gone by the time the event is dispatched.
/// </summary>
public sealed record NotebookDeletedEvent(Guid NotebookId, Guid OwnerId, string? CoverImageKey) : IDomainEvent
{
    public Guid Id { get; } = Guid.NewGuid();
    public DateTimeOffset OccurredOn { get; } = DateTimeOffset.UtcNow;
}
