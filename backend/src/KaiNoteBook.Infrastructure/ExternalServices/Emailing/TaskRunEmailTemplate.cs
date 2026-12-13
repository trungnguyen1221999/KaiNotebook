using System.Net;
using KaiNoteBook.Application.Common.Models;

namespace KaiNoteBook.Infrastructure.ExternalServices.Emailing;

/// <summary>The "your scheduled task finished" email, in the same look as the invite email.</summary>
internal static class TaskRunEmailTemplate
{
    private const string Brand = "#f59e0b";
    private const string BrandForeground = "#18181b";
    private const string Foreground = "#0a0a0a";
    private const string Muted = "#f5f5f5";
    private const string MutedForeground = "#737373";
    private const string Border = "#ebebeb";
    private const string Danger = "#b91c1c";
    private const string FontStack = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
    private const int MaxSummaryChars = 700;

    public static (string Subject, string Html, string Text) Render(TaskRunEmail email, string? notebookUrl, string taskUrl)
    {
        var subject = email.Succeeded ? $"“{email.TaskName}” finished" : $"“{email.TaskName}” failed";
        if (subject.Length > 200) subject = subject[..200];

        var headline = email.Succeeded ? "Your scheduled task finished" : "Your scheduled task failed";
        var detail = email.Succeeded
            ? email.NotebookTitle is null ? "The agent wrote its results into a notebook." : $"The agent wrote its results into “{email.NotebookTitle}”."
            : email.Error ?? "Something went wrong.";
        var summary = email.Succeeded ? Shorten(email.Summary) : null;

        var summaryRow = string.IsNullOrWhiteSpace(summary)
            ? ""
            : $$"""
                <tr><td style="padding:0 32px 20px;">
                  <div style="border-left:3px solid {{Brand}};padding:2px 0 2px 12px;font-size:15px;line-height:1.55;color:{{Foreground}};">{{Encode(summary).Replace("\n", "<br>")}}</div>
                </td></tr>
                """;

        var primary = email.Succeeded && notebookUrl is not null ? ("Open the notebook", notebookUrl) : ("View the run", taskUrl);
        var secondary = email.Succeeded && notebookUrl is not null
            ? $"""<a href="{Encode(taskUrl)}" style="color:{MutedForeground};font-size:13px;text-decoration:underline;margin-left:14px;">Run history</a>"""
            : "";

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
                        <td style="padding-right:10px;"><img src="cid:{{NotebookInviteEmailTemplate.LogoContentId}}" width="36" height="36" alt="" style="display:block;border-radius:9px;border:0;"></td>
                        <td style="font-size:18px;font-weight:700;letter-spacing:-0.01em;color:{{Foreground}};">Kai NoteBook</td>
                      </tr></table>
                    </td></tr>
                    <tr><td style="padding:0 32px 20px;">
                      <p style="margin:0 0 6px;font-size:20px;line-height:1.35;font-weight:700;color:{{(email.Succeeded ? Foreground : Danger)}};">{{headline}}</p>
                      <p style="margin:0 0 4px;font-size:15px;font-weight:600;color:{{Foreground}};">{{Encode(email.TaskName)}}</p>
                      <p style="margin:0;font-size:14px;line-height:1.5;color:{{MutedForeground}};">{{Encode(detail)}}</p>
                    </td></tr>
                    {{summaryRow}}
                    <tr><td style="padding:0 32px 28px;">
                      <a href="{{Encode(primary.Item2)}}" style="display:inline-block;background:{{Brand}};color:{{BrandForeground}};text-decoration:none;font-size:15px;font-weight:700;padding:11px 28px;border-radius:10px;">{{primary.Item1}}</a>{{secondary}}
                    </td></tr>
                  </table>
                  <p style="max-width:480px;margin:16px 0 0;font-size:12px;line-height:1.5;color:{{MutedForeground}};">You get this because email notifications are on for this task. You can turn them off by editing the task.</p>
                </td></tr>
              </table>
            </body>
            </html>
            """;

        var lines = new List<string> { $"{headline}: {email.TaskName}", detail };
        if (!string.IsNullOrWhiteSpace(summary)) lines.Add($"\n{summary}\n");
        lines.Add($"{primary.Item1}: {primary.Item2}");
        if (email.Succeeded && notebookUrl is not null) lines.Add($"Run history: {taskUrl}");
        lines.Add("");
        lines.Add("You get this because email notifications are on for this task. You can turn them off by editing the task.");

        return (subject, html, string.Join("\n", lines));
    }

    private static string? Shorten(string? summary)
    {
        var text = summary?.Trim();
        if (string.IsNullOrEmpty(text)) return null;
        return text.Length > MaxSummaryChars ? text[..MaxSummaryChars].TrimEnd() + "…" : text;
    }

    private static string Encode(string value) => WebUtility.HtmlEncode(value);
}
