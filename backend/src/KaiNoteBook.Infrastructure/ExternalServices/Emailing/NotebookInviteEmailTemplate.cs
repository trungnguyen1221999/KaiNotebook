using System.Net;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Infrastructure.ExternalServices.Emailing;

/// <summary>The "notebook shared with you" email, ported from the previous Next.js template.</summary>
internal static class NotebookInviteEmailTemplate
{
    public static (string Subject, string Html, string Text) Render(NotebookInviteEmail email, string url)
    {
        var who = string.IsNullOrWhiteSpace(email.InviterName) ? email.InviterEmail ?? "Someone" : email.InviterName.Trim();
        var can = email.Role == ShareRole.Edit ? "view and edit" : "view";
        var subject = $"{who} shared “{email.NotebookTitle}” with you";
        if (subject.Length > 200) subject = subject[..200];
        var cta = email.InviteeHasAccount ? "Open notebook" : "Create account & open";
        var hint = email.InviteeHasAccount
            ? "Sign in as this email address to open it."
            : "Create a free account with this email address to open it.";
        var reply = email.InviterEmail is null ? "" : $" Reply to this email to reach {who} ({email.InviterEmail}).";

        var h = new
        {
            Who = Encode(who),
            Reply = Encode(reply),
            Title = Encode(email.NotebookTitle),
            Emoji = Encode(email.NotebookEmoji),
            Url = Encode(url),
            Hint = Encode(hint),
            Message = string.IsNullOrWhiteSpace(email.Message) ? "" : Encode(email.Message).Replace("\n", "<br>"),
        };

        var messageRow = h.Message.Length == 0
            ? ""
            : $$"""
                <tr><td style="padding:16px 32px 0;">
                  <div style="border-left:3px solid #c4b5fd;padding:4px 0 4px 12px;font-size:14px;line-height:1.55;color:#3f3f46;">{{h.Message}}</div>
                </td></tr>
                """;
        var footer = email.InviterEmail is null
            ? ""
            : $$"""<p style="margin:16px 0 0;font-size:11px;color:#a1a1aa;">You got this because {{Encode(email.InviterEmail)}} shared a notebook with this address.</p>""";

        var html = $$"""
            <!doctype html>
            <html lang="en">
            <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{Encode(subject)}}</title></head>
            <body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 16px;">
                <tr><td align="center">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;border:1px solid #e4e4e7;overflow:hidden;">
                    <tr><td style="height:4px;background:linear-gradient(90deg,#6366f1,#8b5cf6,#d946ef);background-color:#8b5cf6;font-size:0;line-height:0;">&nbsp;</td></tr>
                    <tr><td style="padding:32px 32px 8px;">
                      <p style="margin:0 0 20px;font-size:13px;font-weight:600;color:#71717a;">Kai NoteBook</p>
                      <p style="margin:0 0 6px;font-size:18px;line-height:1.4;font-weight:600;">{{h.Who}} shared a notebook with you</p>
                      <p style="margin:0;font-size:14px;line-height:1.5;color:#52525b;">You can {{can}} it.</p>
                    </td></tr>
                    {{messageRow}}
                    <tr><td style="padding:20px 32px 0;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e4e4e7;border-radius:12px;">
                        <tr>
                          <td width="44" style="padding:12px 0 12px 12px;"><div style="width:36px;height:36px;border-radius:10px;background:#f4f4f5;text-align:center;line-height:36px;font-size:18px;">{{h.Emoji}}</div></td>
                          <td style="padding:12px;font-size:15px;font-weight:600;">{{h.Title}}</td>
                          <td align="right" style="padding:12px;font-size:12px;color:#71717a;white-space:nowrap;">{{(email.Role == ShareRole.Edit ? "Can edit" : "Can view")}}</td>
                        </tr>
                      </table>
                    </td></tr>
                    <tr><td style="padding:24px 32px 8px;">
                      <a href="{{h.Url}}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 20px;border-radius:10px;">{{cta}}</a>
                    </td></tr>
                    <tr><td style="padding:8px 32px 32px;font-size:12px;line-height:1.5;color:#71717a;">
                      {{h.Hint}}{{h.Reply}}
                    </td></tr>
                  </table>
                  {{footer}}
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
        textLines.Add($"{cta}: {url}");
        textLines.Add("");
        textLines.Add(hint + reply);

        return (subject, html, string.Join("\n", textLines));
    }

    private static string Encode(string value) => WebUtility.HtmlEncode(value);
}
