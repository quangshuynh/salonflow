import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Booking } from "@/features/booking/types";
import type { EmailProvider, OutgoingEmail } from "@/features/notifications/provider";
import { sendDue, type NotificationQueue, type Outcome } from "@/features/notifications/send";
import type { DueNotification } from "@/features/notifications/types";

const BOOKING: Booking = {
  status: "confirmed",
  startsAt: "2026-06-22T16:00:00.000Z",
  endsAt: "2026-06-22T17:00:00.000Z",
  price: 55,
  contactName: "Grace Hall",
  service: { id: "srv-1", name: "Haircut" },
  staff: { id: "stf-1", name: "Mai Tran" },
  staffRequested: true,
  changeDeadline: "2026-06-21T16:00:00.000Z",
  canChange: true,
  cancellation: null,
  salon: {
    slug: "glow-and-co",
    name: "Glow & Co.",
    brandColor: "emerald",
    email: "hello@glow.example",
    phone: null,
    address: null,
    timeZone: "America/Los_Angeles",
    acceptingBookings: true,
    changeNoticeMin: 1440,
    maxAdvanceDays: 60,
  },
};

const due = (id: string): DueNotification => ({
  id,
  kind: "booked",
  email: `${id}@example.com`,
  token: `token-${id}`,
  booking: BOOKING,
});

function queueOf(...items: DueNotification[]) {
  const outcomes: Record<string, Outcome> = {};
  const queue: NotificationQueue = {
    claim: async (limit) => items.splice(0, limit),
    finish: async (id, outcome) => {
      outcomes[id] = outcome;
    },
  };
  return { queue, outcomes };
}

function providerThat(send: EmailProvider["send"], delivers = true) {
  const sent: OutgoingEmail[] = [];
  const provider: EmailProvider = {
    name: "acme",
    delivers,
    send: async (email) => {
      sent.push(email);
      return send(email);
    },
  };
  return { provider, sent };
}

const settings = { siteUrl: "https://salonflow.example", from: "bookings@salonflow.example" };

describe("sending what is due", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("writes to the customer as the salon, and lets them answer the salon", async () => {
    const { queue, outcomes } = queueOf(due("one"));
    const { provider, sent } = providerThat(async () => ({ ok: true, ref: "ref-1" }));
    const report = await sendDue({ queue, provider, ...settings });

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      id: "one",
      to: "one@example.com",
      from: { name: "Glow & Co.", address: "bookings@salonflow.example" },
      replyTo: "hello@glow.example",
    });
    expect(sent[0].text).toContain("https://salonflow.example/booking/token-one");
    expect(outcomes.one).toEqual({ status: "sent", provider: "acme", ref: "ref-1" });
    expect(report).toEqual({ sent: 1, simulated: 0, retried: 0, failed: 0 });
  });

  it("never records as sent what a provider only pretends to deliver", async () => {
    const { queue, outcomes } = queueOf(due("one"));
    const { provider } = providerThat(async () => ({ ok: true }), false);
    const report = await sendDue({ queue, provider, ...settings });
    expect(outcomes.one).toMatchObject({ status: "simulated" });
    expect(report).toMatchObject({ sent: 0, simulated: 1 });
  });

  it("carries on past a message that can't be sent", async () => {
    const { queue, outcomes } = queueOf(due("bad"), due("down"), due("good"));
    const { provider } = providerThat(async ({ id }) => {
      if (id === "bad") return { ok: false, retry: false, problem: "rejected" };
      if (id === "down") throw new TypeError("fetch failed: down@example.com");
      return { ok: true };
    });
    const report = await sendDue({ queue, provider, ...settings });
    expect(outcomes).toEqual({
      bad: { status: "failed", provider: "acme", problem: "rejected" },
      down: { status: "retry", provider: "acme", problem: "unreachable" },
      good: { status: "sent", provider: "acme" },
    });
    expect(report).toEqual({ sent: 1, simulated: 0, retried: 1, failed: 1 });
  });

  it("keeps going until nothing is due", async () => {
    const { queue, outcomes } = queueOf(...Array.from({ length: 45 }, (_, i) => due(`m${i}`)));
    const { provider } = providerThat(async () => ({ ok: true }));
    const report = await sendDue({ queue, provider, ...settings });
    expect(report.sent).toBe(45);
    expect(Object.keys(outcomes)).toHaveLength(45);
  });

  it("doesn't stop because the outcome of one couldn't be recorded", async () => {
    const { queue, outcomes } = queueOf(due("one"), due("two"));
    const record = queue.finish;
    queue.finish = async (id, outcome) => {
      if (id === "one") throw new Error("connection reset");
      return record(id, outcome);
    };
    const { provider, sent } = providerThat(async () => ({ ok: true }));
    await sendDue({ queue, provider, ...settings });
    expect(sent).toHaveLength(2);
    expect(outcomes).toHaveProperty("two");
  });

  it("logs no addresses", async () => {
    const { queue } = queueOf(due("down"));
    const { provider } = providerThat(async () => {
      throw new Error("no route to down@example.com");
    });
    await sendDue({ queue, provider, ...settings });
    expect(console.error).toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("@example.com");
  });
});
