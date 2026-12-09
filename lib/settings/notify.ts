import "server-only";

import { eq } from "drizzle-orm";

import { db, users } from "@/db";
import { appUrl, sendEmail } from "@/lib/email/client";
import { notificationsOf } from "@/lib/settings/preferences";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Emails a task's owner that a run failed, unless they turned that off. Best effort; never throws. */
export async function notifyTaskFailure(userId: string, task: { id: string; name: string }, error: string | null) {
  try {
    const [user] = await db.select({ email: users.email, preferences: users.preferences }).from(users).where(eq(users.id, userId)).limit(1);
    if (!user || !notificationsOf(user.preferences).taskFailures) return;
    const url = `${appUrl()}/dashboard/scheduled/${task.id}`;
    const reason = error || "The run didn't finish.";
    await sendEmail({
      to: user.email,
      subject: `Scheduled task “${task.name}” failed`,
      text: `Your scheduled task “${task.name}” failed.\n\n${reason}\n\nOpen the task: ${url}\n\nTurn these emails off in Settings → Notifications.`,
      html: `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.5;color:#111">
<p>Your scheduled task <strong>${escapeHtml(task.name)}</strong> failed.</p>
<p style="padding:12px;border-radius:8px;background:#f4f4f5;color:#3f3f46">${escapeHtml(reason)}</p>
<p><a href="${url}" style="color:#7c3aed">Open the task</a></p>
<p style="color:#71717a;font-size:12px">Turn these emails off in Settings → Notifications.</p></div>`,
    });
  } catch (err) {
    console.warn("Couldn't send the task failure email", err instanceof Error ? err.message : err);
  }
}
