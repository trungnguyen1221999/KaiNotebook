using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Notebooks.Events;
using MediatR;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Application.EventHandlers.Notebooks;

/// <summary>
/// Reacts to a deleted notebook by removing what it left in storage: its custom cover and everything
/// uploaded into it. The notebook is already gone by now, so a failure is logged and swallowed rather
/// than failing the delete (a leftover file is only wasted space).
/// </summary>
public sealed class NotebookDeletedEventHandler : INotificationHandler<DomainEventNotification<NotebookDeletedEvent>>
{
    private readonly IFileStorage _storage;
    private readonly ILogger<NotebookDeletedEventHandler> _logger;

    public NotebookDeletedEventHandler(IFileStorage storage, ILogger<NotebookDeletedEventHandler> logger)
    {
        _storage = storage;
        _logger = logger;
    }

    public async Task Handle(DomainEventNotification<NotebookDeletedEvent> notification, CancellationToken cancellationToken)
    {
        var domainEvent = notification.DomainEvent;

        try
        {
            await _storage.DeleteByPrefixAsync(StorageKeys.NotebookPrefix(domainEvent.OwnerId, domainEvent.NotebookId), cancellationToken);
            if (domainEvent.CoverImageKey is { } coverKey) await _storage.DeleteAsync(coverKey, cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(ex, "Could not delete the files of deleted notebook {NotebookId}", domainEvent.NotebookId);
        }
    }
}
