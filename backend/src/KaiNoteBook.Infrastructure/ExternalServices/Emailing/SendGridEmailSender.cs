using System.Text.RegularExpressions;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using SendGrid;
using SendGrid.Helpers.Mail;

namespace KaiNoteBook.Infrastructure.ExternalServices.Emailing;

/// <summary><see cref="IEmailSender"/> backed by SendGrid's v3 mail send API.</summary>
public sealed partial class SendGridEmailSender : IEmailSender
{
    private readonly ISendGridClient _client;
    private readonly SendGridOptions _options;

    public SendGridEmailSender(ISendGridClient client, SendGridOptions options)
    {
        _client = client;
        _options = options;
    }

    public async Task SendNotebookInviteAsync(NotebookInviteEmail email, CancellationToken cancellationToken = default)
    {
        var path = $"/notebooks/{email.NotebookId}";
        var url = email.InviteeHasAccount
            ? $"{_options.FrontendOrigin}{path}"
            : $"{_options.FrontendOrigin}/sign-up?next={Uri.EscapeDataString(path)}";
        var (subject, html, text) = NotebookInviteEmailTemplate.Render(email, url);

        var inviter = string.IsNullOrWhiteSpace(email.InviterName) ? null : SafeDisplayName(email.InviterName);
        var message = MailHelper.CreateSingleEmail(
            new EmailAddress(_options.FromEmail, string.IsNullOrEmpty(inviter) ? _options.FromName : $"{inviter} via {_options.FromName}"),
            new EmailAddress(email.To.Value),
            subject,
            text,
            html);
        if (email.InviterEmail is not null) message.SetReplyTo(new EmailAddress(email.InviterEmail, email.InviterName));

        var response = await _client.SendEmailAsync(message, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Body.ReadAsStringAsync(cancellationToken);
            throw new InvalidOperationException($"SendGrid rejected the email ({(int)response.StatusCode}): {body}");
        }
    }

    // Names are shown in the From header, so drop anything that looks like an address or link, as the previous Next.js client did.
    private static string SafeDisplayName(string name)
    {
        var clean = AddressOrLink().Replace(name, "");
        clean = Regex.Replace(clean.Replace('<', ' ').Replace('>', ' ').Replace('"', ' '), @"\s+", " ").Trim();
        return clean.Length > 60 ? clean[..60] : clean;
    }

    [GeneratedRegex(@"\S+@\S+|https?://\S+|www\.\S+", RegexOptions.IgnoreCase)]
    private static partial Regex AddressOrLink();
}
