using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Infrastructure.ExternalServices.Emailing;

/// <summary>
/// Fallback <see cref="IEmailSender"/> used when no SendGrid API key is
/// configured: only logs what it would have sent, so local development works
/// without a provider.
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

    public Task SendTaskRunAsync(TaskRunEmail email, CancellationToken cancellationToken = default)
    {
        _logger.LogWarning(
            "IEmailSender is not configured yet — would have emailed {Email} that task {TaskId} {Outcome}",
            email.To,
            email.TaskId,
            email.Succeeded ? "finished" : "failed");
        return Task.CompletedTask;
    }
}
