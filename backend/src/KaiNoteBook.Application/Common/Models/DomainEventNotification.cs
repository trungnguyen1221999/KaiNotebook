using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Common.Models;

/// <summary>
/// Wraps a plain <see cref="IDomainEvent"/> so it can flow through MediatR's
/// pub-sub as an <see cref="INotification"/> — keeps the Domain layer free of
/// any dependency on MediatR. A handler for a given domain event subscribes
/// by implementing <c>INotificationHandler&lt;DomainEventNotification&lt;TDomainEvent&gt;&gt;</c>.
/// </summary>
public sealed class DomainEventNotification<TDomainEvent> : INotification
    where TDomainEvent : IDomainEvent
{
    public TDomainEvent DomainEvent { get; }

    public DomainEventNotification(TDomainEvent domainEvent)
    {
        DomainEvent = domainEvent;
    }
}
