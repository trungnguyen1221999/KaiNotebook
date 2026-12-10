using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Notebooks.Events;
using MediatR;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Application.EventHandlers.Notebooks;

/// <summary>
/// Reacts to a notebook invite by sending the invitee an email — mirrors the
/// invite email the previous Next.js implementation sent in
/// frontend/lib/notebooks/share-actions.ts.
/// </summary>
public sealed class NotebookShareCreatedEventHandler : INotificationHandler<DomainEventNotification<NotebookShareCreatedEvent>>
{
    private readonly IEmailSender _emailSender;
    private readonly ILogger<NotebookShareCreatedEventHandler> _logger;

    public NotebookShareCreatedEventHandler(IEmailSender emailSender, ILogger<NotebookShareCreatedEventHandler> logger)
    {
        _emailSender = emailSender;
        _logger = logger;
    }

    public Task Handle(DomainEventNotification<NotebookShareCreatedEvent> notification, CancellationToken cancellationToken)
    {
        var domainEvent = notification.DomainEvent;
        var email = new NotebookInviteEmail(
            domainEvent.Email,
            domainEvent.NotebookId,
            domainEvent.NotebookTitle,
            domainEvent.NotebookEmoji,
            domainEvent.Role,
            domainEvent.InvitedBy);

        _logger.LogInformation(
            "Sending invite email for notebook {NotebookId} to {Email}",
            domainEvent.NotebookId,
            domainEvent.Email);

        return _emailSender.SendNotebookInviteAsync(email, cancellationToken);
    }
}

