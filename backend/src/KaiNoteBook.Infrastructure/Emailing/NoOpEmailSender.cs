using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Infrastructure.Emailing;

/// <summary>
/// Placeholder <see cref="IEmailSender"/> that only logs what it would have
/// sent — lets the app start (and keeps event handlers satisfiable) before a
/// real provider is wired up. TODO: replace with a real implementation
/// (the old Next.js app used CloudHike Email, see frontend/lib/email/client.ts).
/// </summary>
public sealed class NoOpEmailSender : IEmailSender
{
    private readonly ILogger<NoOpEmailSender> _logger;

    public NoOpEmailSender(ILogger<NoOpEmailSender> logger)
    {
        _logger = logger;
    }

    public Task SendNotebookInviteAsync(NotebookInviteEmail email, CancellationToken cancellationToken = default)
    {
        _logger.LogWarning(
            "IEmailSender is not configured yet — would have sent a notebook invite for {NotebookId} to {Email}",
            email.NotebookId,
            email.To);
        return Task.CompletedTask;
    }
}
