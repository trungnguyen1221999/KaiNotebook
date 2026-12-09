import "server-only";

/**
 * Thin client for CloudHike Email (transactional mail).
 * Docs: https://cloudhike.dev/docs/md/email
 *
 * Server only: EMAIL_API_KEY can send as this project.
 */

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Display name, 1–60 chars, no address or link. */
  fromName?: string;
  replyTo?: string;
};

export type SendResult =
  | { ok: true; id?: string }
  | { ok: false; reason: "not-configured" | "rate-limited" | "rejected" | "failed"; error: string };

/** The longest we'll wait on a 429 before giving up on a message. */
const MAX_RETRY_WAIT_MS = 5_000;

function config() {
  const url = process.env.EMAIL_API_URL?.trim().replace(/\/+$/, "");
  const key = process.env.EMAIL_API_KEY?.trim();
  return url && key ? { url, key } : null;
}

export const emailConfigured = () => config() !== null;

/** The app's public origin, for links in emails. */
export function appUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").trim().replace(/\/+$/, "");
}

/** A display name CloudHike accepts: no addresses, links or line breaks, 1–60 chars. */
export function safeFromName(name: string | null | undefined, fallback = "Kai NoteBook") {
  const clean = (name ?? "")
    .replace(/\S+@\S+/g, "")
    .replace(/https?:\/\/\S+|www\.\S+/gi, "")
    .replace(/[\r\n<>"]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return clean || fallback;
}

/**
 * Sends one email. Never throws: email is a side effect, so callers decide
 * whether a failure matters. A 429 is retried once if the wait is short.
 */
export async function sendEmail(message: EmailMessage, via?: { url: string; key: string } | null): Promise<SendResult> {
  const cfg = via ?? config();
  if (!cfg) return { ok: false, reason: "not-configured", error: "Email is not configured. Set EMAIL_API_URL and EMAIL_API_KEY." };

  const body = JSON.stringify({
    to: message.to,
    subject: message.subject.replace(/[\r\n]+/g, " ").slice(0, 200),
    html: message.html,
    text: message.text,
    ...(message.fromName ? { fromName: safeFromName(message.fromName) } : {}),
    ...(message.replyTo ? { replyTo: message.replyTo } : {}),
  });

  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${cfg.url}/send`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": cfg.key },
        body,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      console.error("Email send failed", err);
      return { ok: false, reason: "failed", error: "Couldn't reach the email service." };
    }

    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after")) * 1000;
      if (attempt === 0 && Number.isFinite(wait) && wait <= MAX_RETRY_WAIT_MS) {
        await new Promise((r) => setTimeout(r, Math.max(wait, 500)));
        continue;
      }
      return { ok: false, reason: "rate-limited", error: "Too many emails right now. Try again in a little while." };
    }

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error(`Email send rejected (${res.status})`, detail.slice(0, 500));
      return { ok: false, reason: "rejected", error: "The email service didn't accept the message." };
    }

    const data = (await res.json().catch(() => null)) as { results?: { to: string; id?: string; status?: string }[] } | null;
    const result = data?.results?.[0];
    // Addresses that bounced or complained before are suppressed by CloudHike.
    if (result?.status && /suppress|reject|fail/i.test(result.status)) {
      return { ok: false, reason: "rejected", error: `Not delivered (${result.status}).` };
    }
    return { ok: true, id: result?.id };
  }
  return { ok: false, reason: "rate-limited", error: "Too many emails right now. Try again in a little while." };
}
