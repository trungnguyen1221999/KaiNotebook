using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Infrastructure.Events;

/// <summary>
/// Bridges the Domain's plain <see cref="IDomainEvent"/> into MediatR: wraps
/// each event in a <see cref="DomainEventNotification{TDomainEvent}"/> closed
/// over its concrete runtime type and publishes it. This is the only place
/// that knows about MediatR — Domain and the event types themselves don't.
/// </summary>
public sealed class MediatRDomainEventDispatcher : IDomainEventDispatcher
{
    private readonly IPublisher _publisher;

    public MediatRDomainEventDispatcher(IPublisher publisher)
    {
        _publisher = publisher;
    }

    public async Task DispatchEventsAsync(IEnumerable<Entity> entities, CancellationToken cancellationToken = default)
    {
        var entityList = entities.ToList();
        var domainEvents = entityList.SelectMany(e => e.DomainEvents).ToList();
        foreach (var entity in entityList) entity.ClearDomainEvents();

        // `domainEvent` is only known as IDomainEvent here; `dynamic` makes the
        // call below bind to the closed PublishDomainEvent<TConcrete> overload
        // for its actual runtime type, so MediatR dispatches to the handler
        // that's subscribed to that specific event, not to IDomainEvent itself.
        foreach (dynamic domainEvent in domainEvents)
            await PublishDomainEvent(domainEvent, cancellationToken);
    }

    private Task PublishDomainEvent<TDomainEvent>(TDomainEvent domainEvent, CancellationToken cancellationToken)
        where TDomainEvent : IDomainEvent
        => _publisher.Publish(new DomainEventNotification<TDomainEvent>(domainEvent), cancellationToken);
}
