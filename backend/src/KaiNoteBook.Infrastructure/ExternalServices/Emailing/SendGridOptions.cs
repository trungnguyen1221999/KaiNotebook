namespace KaiNoteBook.Infrastructure.ExternalServices.Emailing;

/// <summary>Settings for <see cref="SendGridEmailSender"/>, read from configuration (see <see cref="AppSettings.SendGrid"/>).</summary>
public sealed record SendGridOptions(string ApiKey, string FromEmail, string FromName, string FrontendOrigin);
