import { writeEmail } from "@/features/notifications/email";
import type { Delivery, EmailProvider } from "@/features/notifications/provider";
import type { DueNotification } from "@/features/notifications/types";
import { logFailure } from "@/lib/log";

/** What became of one message, as the queue records it. */
export type Outcome = {
  status: "sent" | "simulated" | "retry" | "failed";
  provider: string;
  ref?: string;
  problem?: string;
};

export type NotificationQueue = {
  /** Takes up to so many messages that are due, so nobody else gets them. */
  claim(limit: number): Promise<DueNotification[]>;
  finish(id: string, outcome: Outcome): Promise<void>;
};

export type SendReport = Record<"sent" | "simulated" | "retried" | "failed", number>;

const BATCH = 20;

/**
 * Sends everything that is due, one at a time: providers limit how fast they
 * can be handed messages, and there is no hurry.
 *
 * One bad message never holds up the rest. If its outcome can't be recorded
 * either, the database hands it out again after ten minutes.
 */
export async function sendDue({
  queue,
  provider,
  siteUrl,
  from,
}: {
  queue: NotificationQueue;
  provider: EmailProvider;
  /** Where the links in the emails lead. */
  siteUrl: string;
  /** The address they come from. The name on them is the salon's. */
  from: string;
}): Promise<SendReport> {
  const report: SendReport = { sent: 0, simulated: 0, retried: 0, failed: 0 };
  for (;;) {
    const batch = await queue.claim(BATCH);
    for (const item of batch) {
      const outcome = toOutcome(await deliver(item), provider);
      report[outcome.status === "retry" ? "retried" : outcome.status] += 1;
      try {
        await queue.finish(item.id, outcome);
      } catch (error) {
        logFailure("notifications", "record outcome", error);
      }
    }
    if (batch.length < BATCH) return report;
  }

  async function deliver(item: DueNotification): Promise<Delivery> {
    const { salon } = item.booking;
    try {
      return await provider.send({
        ...writeEmail({ ...item, siteUrl }),
        id: item.id,
        to: item.email,
        from: { name: salon.name, address: from },
        replyTo: salon.email,
      });
    } catch (error) {
      logFailure("notifications", "send", error);
      return { ok: false, retry: true, problem: "unreachable" };
    }
  }
}

function toOutcome(delivery: Delivery, { name, delivers }: EmailProvider): Outcome {
  if (!delivery.ok) {
    return {
      status: delivery.retry ? "retry" : "failed",
      provider: name,
      problem: delivery.problem,
    };
  }
  return {
    status: delivers ? "sent" : "simulated",
    provider: name,
    ...(delivery.ref ? { ref: delivery.ref } : {}),
  };
}
