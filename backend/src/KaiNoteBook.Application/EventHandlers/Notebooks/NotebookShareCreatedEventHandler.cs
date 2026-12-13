using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Users;
using KaiNoteBook.Domain.Notebooks.Events;
using KaiNoteBook.Domain.Users.Entities;
using MediatR;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Application.EventHandlers.Notebooks;

/// <summary>
/// Reacts to a notebook invite by emailing the invitee (unless the inviter
/// turned that off). Access is already granted by the time this runs, so a
/// failure to send is logged and swallowed rather than failing the invite.
/// </summary>
public sealed class NotebookShareCreatedEventHandler : INotificationHandler<DomainEventNotification<NotebookShareCreatedEvent>>
{
    private readonly IEmailSender _emailSender;
    private readonly IRepository<User> _users;
    private readonly ILogger<NotebookShareCreatedEventHandler> _logger;

    public NotebookShareCreatedEventHandler(IEmailSender emailSender, IRepository<User> users, ILogger<NotebookShareCreatedEventHandler> logger)
    {
        _emailSender = emailSender;
        _users = users;
        _logger = logger;
    }

    public async Task Handle(DomainEventNotification<NotebookShareCreatedEvent> notification, CancellationToken cancellationToken)
    {
        var domainEvent = notification.DomainEvent;
        if (!domainEvent.NotifyInvitee) return;

        try
        {
            // An invitee who turned share emails off in Settings isn't emailed, whatever the inviter chose.
            var invitees = await _users.ListAsync(new UsersByEmailsSpecification([domainEvent.Email.Value]), cancellationToken);
            if (invitees.Any(u => !u.NotifyOnShare)) return;

            var inviter = domainEvent.InvitedBy is { } inviterId
                ? await _users.FindByIdAsync(inviterId, cancellationToken)
                : null;

            var email = new NotebookInviteEmail(
                domainEvent.Email,
                domainEvent.NotebookId,
                domainEvent.NotebookTitle,
                domainEvent.NotebookEmoji,
                domainEvent.Role,
                inviter?.Name,
                inviter?.Email?.Value,
                domainEvent.Message);

            await _emailSender.SendNotebookInviteAsync(email, cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(
                ex,
                "Could not send the invite email for notebook {NotebookId} to {Email}",
                domainEvent.NotebookId,
                domainEvent.Email);
        }
    }
}
