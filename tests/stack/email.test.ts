import { randomBytes } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { localInbox } from "@/features/notifications/local-inbox";
import { notificationQueue } from "@/features/notifications/queue";
import { sendDue } from "@/features/notifications/send";

import { connect, findStack } from "../../scripts/lib/local-stack.mjs";
import { everyOwner, stranger, type Owner } from "./salons";

/**
 * From a booking to the email about it, through the real queue and into the
 * local inbox.
 */

const SITE = "https://salonflow.example";
const email = `${randomBytes(8).toString("hex")}@example.com`;

let stack: { url: string; key: string; secretKey: string; mailbox: string };
let harbor: Owner;
let northside: Owner;

beforeAll(async () => {
  stack = findStack()!;
  [harbor, northside] = await everyOwner();
  await send();
});

const send = () =>
  sendDue({
    queue: notificationQueue(connect({ url: stack.url, key: stack.secretKey })),
    provider: localInbox(stack.mailbox),
    siteUrl: SITE,
    from: "bookings@salonflow.example",
  });

type Mail = { Subject: string; Text: string; HTML: string; From: { Name: string }; ReplyTo: { Address: string }[] };

/** What has arrived for our customer, newest first. */
async function received(): Promise<Mail[]> {
  const inbox = (path: string) => fetch(`${stack.mailbox}/api/v1/${path}`).then((r) => r.json());
  const { messages } = await inbox(`search?query=${encodeURIComponent(`to:${email}`)}`);
  return Promise.all(messages.map(({ ID }: { ID: string }) => inbox(`message/${ID}`)));
}

/** Books the first free hour at Harbor & Vine, a couple of weeks out. */
async function book() {
  const visitor = stranger();
  const slug = harbor.salon.bookingPage.replace("/book/", "");
  const { data: page } = await visitor.rpc("get_booking_page", { p_slug: slug });
  const service = page.services[0];
  for (let hour = 0; hour < 24 * 20; hour += 1) {
    const at = new Date(Math.ceil(Date.now() / 3_600_000 + 24 * 16 + hour) * 3_600_000);
    const { data, error } = await visitor.rpc("create_booking", {
      p_slug: slug,
      p_service_id: service.id,
      p_staff_id: null,
      p_starts_at: at.toISOString(),
      p_name: "Mail Tester",
      p_email: email,
      p_phone: "(555) 010-9333",
      p_note: "",
      p_price_cents: service.price_cents,
      p_token: randomBytes(32).toString("base64url"),
    });
    if (!error) return { service: service.name as string, startsAt: data.starts_at as string };
    if (error.message !== "slot_unavailable") throw new Error(error.message);
  }
  throw new Error("Nothing is free");
}

describe("email about a booking", () => {
  it("arrives, and opens the booking", async () => {
    const { service, startsAt } = await book();
    expect(await received()).toHaveLength(0);
    expect(await send()).toEqual({ sent: 0, simulated: 1, retried: 0, failed: 0 });

    const [mail, ...others] = await received();
    expect(others).toHaveLength(0);
    expect(mail.Subject).toContain(`You're booked: ${service}`);
    expect(mail.From.Name).toBe(harbor.salon.name);
    expect(mail.ReplyTo[0].Address).toBeTruthy();

    const token = mail.Text.match(/https:\/\/salonflow\.example\/booking\/(\S+)/)![1];
    const { data } = await stranger().rpc("get_booking", { p_token: token });
    expect(data).toMatchObject({ contact_name: "Mail Tester", starts_at: startsAt });
  });

  it("follows what the salon does with it, once each", async () => {
    const { data } = await harbor.client
      .from("appointments")
      .select("id, customers!inner(email)")
      .eq("customers.email", email)
      .single();
    await harbor.client.from("appointments").update({ status: "cancelled" }).eq("id", data!.id);
    await send();
    await send();
    const mails = await received();
    expect(mails).toHaveLength(2);
    expect(mails[0].Subject).toMatch(/^Cancelled: /);
  });

  it("is on the salon's record as simulated, and on nobody else's", async () => {
    const mine = await harbor.client
      .from("notifications")
      .select("kind, status, provider, appointments!inner(customers!inner(email))")
      .eq("appointments.customers.email", email)
      .order("created_at");
    expect(mine.data).toMatchObject([
      { kind: "booked", status: "simulated", provider: "local-inbox" },
      { kind: "cancelled", status: "simulated", provider: "local-inbox" },
    ]);
    const { data } = await northside.client.from("notifications").select("business_id");
    expect(data!.every((row) => row.business_id === northside.businessId)).toBe(true);
  });

  it("can't be collected by a salon or a stranger", async () => {
    for (const client of [harbor.client, stranger()]) {
      const { error } = await client.rpc("claim_notifications", { p_limit: 1 });
      expect(error?.code).toBe("42501");
    }
  });
});
