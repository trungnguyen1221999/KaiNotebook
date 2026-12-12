using System.Net;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Infrastructure.ExternalServices.Emailing;

/// <summary>
/// The "notebook shared with you" email. Colors mirror the frontend's light theme
/// (frontend/app/globals.css): a white card on a light gray page, dark text, and the
/// gold brand accent used by the logo.
/// </summary>
internal static class NotebookInviteEmailTemplate
{
    /// <summary>The Content-ID the logo is attached under; the HTML references it as <c>cid:kai-logo</c>.</summary>
    public const string LogoContentId = "kai-logo";

    private const string Brand = "#f59e0b";
    private const string BrandForeground = "#18181b";
    private const string Foreground = "#0a0a0a";
    private const string Muted = "#f5f5f5";
    private const string MutedForeground = "#737373";
    private const string Border = "#ebebeb";
    private const string FontStack = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

    public static (string Subject, string Html, string Text) Render(NotebookInviteEmail email, string url)
    {
        var who = string.IsNullOrWhiteSpace(email.InviterName) ? email.InviterEmail ?? "Someone" : email.InviterName.Trim();
        var can = email.Role == ShareRole.Edit ? "view and edit" : "view";
        var subject = $"{who} shared “{email.NotebookTitle}” with you";
        if (subject.Length > 200) subject = subject[..200];
        var hint = $"Sign in with {email.To.Value} to open it.";

        var messageRow = string.IsNullOrWhiteSpace(email.Message)
            ? ""
            : $$"""
                <tr><td style="padding:0 32px 20px;">
                  <div style="border-left:3px solid {{Brand}};padding:2px 0 2px 12px;font-size:15px;line-height:1.55;color:{{Foreground}};">{{Encode(email.Message).Replace("\n", "<br>")}}</div>
                </td></tr>
                """;

        var html = $$"""
            <!doctype html>
            <html lang="en">
            <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{Encode(subject)}}</title></head>
            <body style="margin:0;padding:0;background:{{Muted}};font-family:{{FontStack}};color:{{Foreground}};">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{{Muted}};padding:32px 16px;">
                <tr><td align="center">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;border:1px solid {{Border}};">
                    <tr><td style="padding:28px 32px 20px;">
                      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
                        <td style="padding-right:10px;"><img src="cid:{{LogoContentId}}" width="36" height="36" alt="" style="display:block;border-radius:9px;border:0;"></td>
                        <td style="font-size:18px;font-weight:700;letter-spacing:-0.01em;color:{{Foreground}};">Kai NoteBook</td>
                      </tr></table>
                    </td></tr>
                    <tr><td style="padding:0 32px 20px;">
                      <p style="margin:0 0 6px;font-size:20px;line-height:1.35;font-weight:700;color:{{Foreground}};">{{Encode(who)}} shared a notebook with you</p>
                      <p style="margin:0;font-size:14px;line-height:1.5;color:{{MutedForeground}};">You can {{can}} it.</p>
                    </td></tr>
                    {{messageRow}}
                    <tr><td style="padding:0 32px 24px;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{{Muted}};border:1px solid {{Border}};border-radius:12px;">
                        <tr>
                          <td width="40" style="padding:12px 0 12px 14px;font-size:22px;line-height:1;">{{Encode(email.NotebookEmoji)}}</td>
                          <td style="padding:12px 12px 12px 10px;font-size:15px;font-weight:600;color:{{Foreground}};">{{Encode(email.NotebookTitle)}}</td>
                          <td align="right" style="padding:12px 14px 12px 0;font-size:12px;color:{{MutedForeground}};white-space:nowrap;">{{(email.Role == ShareRole.Edit ? "Can edit" : "Can view")}}</td>
                        </tr>
                      </table>
                    </td></tr>
                    <tr><td style="padding:0 32px 20px;">
                      <a href="{{Encode(url)}}" style="display:inline-block;background:{{Brand}};color:{{BrandForeground}};text-decoration:none;font-size:15px;font-weight:700;padding:11px 28px;border-radius:10px;">Open</a>
                    </td></tr>
                    <tr><td style="padding:0 32px 28px;font-size:12px;line-height:1.5;color:{{MutedForeground}};">{{Encode(hint)}}</td></tr>
                  </table>
                </td></tr>
              </table>
            </body>
            </html>
            """;

        var textLines = new List<string>
        {
            $"{who} shared a notebook with you: {email.NotebookTitle}",
            $"You can {can} it.",
        };
        if (!string.IsNullOrWhiteSpace(email.Message)) textLines.Add($"\n\"{email.Message}\"\n");
        textLines.Add($"Open: {url}");
        textLines.Add("");
        textLines.Add(hint);

        return (subject, html, string.Join("\n", textLines));
    }

    private static string Encode(string value) => WebUtility.HtmlEncode(value);
}
