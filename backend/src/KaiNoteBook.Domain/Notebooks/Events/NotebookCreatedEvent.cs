using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Domain.Notebooks.Events;

/// <summary>
/// Raised when a new notebook is created, e.g. so a welcome page can be
/// seeded for it. Carries the notebook's state as of creation, so a handler
/// never has to re-query it just to know the title/emoji/cover it was created with.
/// </summary>
public sealed record NotebookCreatedEvent(
    Guid NotebookId,
    Guid OwnerId,
    string Title,
    string Emoji,
    Cover Cover,
    Template DefaultTemplate,
    LinkAccess LinkAccess) : IDomainEvent
{
    public Guid Id { get; } = Guid.NewGuid();
    public DateTimeOffset OccurredOn { get; } = DateTimeOffset.UtcNow;
}
