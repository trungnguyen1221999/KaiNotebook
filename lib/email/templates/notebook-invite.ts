import "server-only";

import type { ShareRole } from "@/lib/notebooks/sharing";

/** The email someone gets when a notebook is shared with them. */

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function notebookInviteEmail({
  inviterName,
  inviterEmail,
  notebookTitle,
  notebookEmoji,
  role,
  url,
  message,
  hasAccount,
}: {
  inviterName: string | null;
  inviterEmail: string;
  notebookTitle: string;
  notebookEmoji: string;
  role: ShareRole;
  /** Where the button goes: the notebook, or sign-up that returns to it. */
  url: string;
  /** Optional note from the person sharing. */
  message?: string;
  hasAccount: boolean;
}) {
  const who = inviterName?.trim() || inviterEmail;
  const can = role === "edit" ? "view and edit" : "view";
  const subject = `${who} shared “${notebookTitle}” with you`.slice(0, 200);
  const cta = hasAccount ? "Open notebook" : "Create account & open";
  const hint = hasAccount
    ? `Sign in as this email address to open it.`
    : `Create a free account with this email address to open it.`;

  const h = {
    who: escapeHtml(who),
    email: escapeHtml(inviterEmail),
    title: escapeHtml(notebookTitle),
    emoji: escapeHtml(notebookEmoji),
    url: escapeHtml(url),
    message: message ? escapeHtml(message).replace(/\n/g, "<br>") : "",
  };

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;border:1px solid #e4e4e7;overflow:hidden;">
        <tr><td style="height:4px;background:linear-gradient(90deg,#6366f1,#8b5cf6,#d946ef);background-color:#8b5cf6;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:32px 32px 8px;">
          <p style="margin:0 0 20px;font-size:13px;font-weight:600;color:#71717a;">Kai NoteBook</p>
          <p style="margin:0 0 6px;font-size:18px;line-height:1.4;font-weight:600;">${h.who} shared a notebook with you</p>
          <p style="margin:0;font-size:14px;line-height:1.5;color:#52525b;">You can ${can} it.</p>
        </td></tr>
        ${
          h.message
            ? `<tr><td style="padding:16px 32px 0;">
          <div style="border-left:3px solid #c4b5fd;padding:4px 0 4px 12px;font-size:14px;line-height:1.55;color:#3f3f46;">${h.message}</div>
        </td></tr>`
            : ""
        }
        <tr><td style="padding:20px 32px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e4e4e7;border-radius:12px;">
            <tr>
              <td width="44" style="padding:12px 0 12px 12px;"><div style="width:36px;height:36px;border-radius:10px;background:#f4f4f5;text-align:center;line-height:36px;font-size:18px;">${h.emoji}</div></td>
              <td style="padding:12px;font-size:15px;font-weight:600;">${h.title}</td>
              <td align="right" style="padding:12px;font-size:12px;color:#71717a;white-space:nowrap;">${role === "edit" ? "Can edit" : "Can view"}</td>
            </tr>
          </table>
        </td></tr>
        <tr><td style="padding:24px 32px 8px;">
          <a href="${h.url}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 20px;border-radius:10px;">${cta}</a>
        </td></tr>
        <tr><td style="padding:8px 32px 32px;font-size:12px;line-height:1.5;color:#71717a;">
          ${hint} Reply to this email to reach ${h.who} (${h.email}).
        </td></tr>
      </table>
      <p style="margin:16px 0 0;font-size:11px;color:#a1a1aa;">You got this because ${h.email} shared a notebook with this address.</p>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    `${who} shared a notebook with you: ${notebookTitle}`,
    `You can ${can} it.`,
    message ? `\n"${message}"\n` : "",
    `${cta}: ${url}`,
    "",
    `${hint} Reply to this email to reach ${who} (${inviterEmail}).`,
  ]
    .filter((l) => l !== "")
    .join("\n");

  return { subject, html, text };
}
