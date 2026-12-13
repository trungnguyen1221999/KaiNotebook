using KaiNoteBook.Application.Common.Models;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>
/// Sends transactional emails. Implemented in Infrastructure, wrapping
/// whatever provider is configured (SMTP, Resend, SES...) — the Application
/// layer only knows it can ask for an email to be sent, not how.
/// </summary>
public interface IEmailSender
{
    Task SendNotebookInviteAsync(NotebookInviteEmail email, CancellationToken cancellationToken = default);

    /// <summary>Tells a user a scheduled task finished, with a link to what it wrote.</summary>
    Task SendTaskRunAsync(TaskRunEmail email, CancellationToken cancellationToken = default);
}
