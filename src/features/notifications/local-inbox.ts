import type { Delivery, EmailProvider, OutgoingEmail } from "@/features/notifications/provider";

/**
 * The mailbox that comes with the local Supabase stack (Mailpit). It shows
 * what would have been sent, and delivers to nobody.
 */
export function localInbox(url: string): EmailProvider {
  const { hostname } = new URL(url);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(hostname)) {
    throw new Error(`The local inbox has to be on this machine, not on ${hostname}.`);
  }

  async function send(email: OutgoingEmail): Promise<Delivery> {
    const response = await fetch(new URL("/api/v1/send", url), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        From: { Name: email.from.name, Email: email.from.address },
        To: [{ Email: email.to }],
        ReplyTo: email.replyTo ? [{ Email: email.replyTo }] : [],
        Subject: email.subject,
        Text: email.text,
        HTML: email.html,
        Headers: { "X-Notification-Id": email.id },
      }),
    });
    if (response.ok) {
      const { ID } = (await response.json()) as { ID: string };
      return { ok: true, ref: ID };
    }
    if (response.status === 429 || response.status >= 500) {
      return { ok: false, retry: true, problem: "busy" };
    }
    return { ok: false, retry: false, problem: "rejected" };
  }

  return { name: "local-inbox", delivers: false, send };
}
