using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>
/// Dispatches the domain events raised by a set of entities since they were
/// loaded, then clears them. Implemented in Infrastructure and called right
/// after <c>SaveChanges</c> succeeds, so handlers only ever run for changes
/// that were actually persisted — never for a change that got rolled back.
/// </summary>
public interface IDomainEventDispatcher
{
    Task DispatchEventsAsync(IEnumerable<Entity> entities, CancellationToken cancellationToken = default);
}
