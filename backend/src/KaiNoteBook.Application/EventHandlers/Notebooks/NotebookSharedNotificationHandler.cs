using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Users;
using KaiNoteBook.Domain.Notebooks.Events;
using KaiNoteBook.Domain.Users.Entities;
using MediatR;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Application.EventHandlers.Notebooks;

/// <summary>
/// Reacts to a notebook invite by telling the invitee, if they have an account and a page open, so the shared notebook shows up
/// without a reload. This is separate from the email (which the inviter may turn off and the invitee may refuse): it is the app
/// talking to someone who is using it. Best effort, like the email.
/// </summary>
public sealed class NotebookSharedNotificationHandler : INotificationHandler<DomainEventNotification<NotebookShareCreatedEvent>>
{
    private readonly IRepository<User> _users;
    private readonly IUserNotifier _notifier;
    private readonly ILogger<NotebookSharedNotificationHandler> _logger;

    public NotebookSharedNotificationHandler(IRepository<User> users, IUserNotifier notifier, ILogger<NotebookSharedNotificationHandler> logger)
    {
        _users = users;
        _notifier = notifier;
        _logger = logger;
    }

    public async Task Handle(DomainEventNotification<NotebookShareCreatedEvent> notification, CancellationToken cancellationToken)
    {
        var shared = notification.DomainEvent;
        try
        {
            var invitees = await _users.ListAsync(new UsersByEmailsSpecification([shared.Email.Value]), cancellationToken);
            if (invitees.Count == 0) return;

            var inviter = shared.InvitedBy is { } inviterId ? await _users.FindByIdAsync(inviterId, cancellationToken) : null;
            var who = inviter?.Name is { Length: > 0 } name ? name : "Someone";
            var message = $"{who} shared “{shared.NotebookTitle}” with you";

            foreach (var invitee in invitees) await _notifier.NotifyAsync(invitee.Id, UserEventKind.NotebookShared, message, $"/notebooks/{shared.NotebookId}", cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(ex, "Could not tell the invitee about the share of notebook {NotebookId}", shared.NotebookId);
        }
    }
}
