namespace KaiNoteBook.Domain.Common;

/// <summary>
/// Something that happened to an aggregate that other parts of the system may
/// care about (e.g. notifying collaborators, invalidating a cache). Raised by
/// an <see cref="Entity"/> via <c>AddDomainEvent</c> and dispatched by the
/// Infrastructure layer after the change is persisted — entities never
/// dispatch events themselves, so raising one can't have side effects if the
/// surrounding save fails.
/// </summary>
public interface IDomainEvent
{
    Guid Id { get; }
    DateTimeOffset OccurredOn { get; }
}
