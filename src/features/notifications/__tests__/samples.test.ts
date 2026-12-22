import { describe, expect, it } from "vitest";

import { DEMO_BUSINESS } from "@/features/demo/catalog";
import { sampleEmails } from "@/features/notifications/samples";

const NOW = Date.parse("2026-06-17T20:00:00Z");
const samples = (
  changes: Partial<typeof DEMO_BUSINESS> = {},
  about = { service: "Blowout", staff: "Mai Tran", price: 45 }
) => sampleEmails({ settings: { ...DEMO_BUSINESS, ...changes }, about, now: NOW });
const kinds = (list: ReturnType<typeof samples>) => list.map(({ kind }) => kind);

describe("what an owner is shown of their customers' email", () => {
  it("is what a salon like theirs would send, and nothing it wouldn't", () => {
    expect(kinds(samples({ bookingAutoConfirm: true, reminderLeadMin: 1440 }))).toEqual([
      "booked",
      "changed",
      "cancelled",
      "reminder",
    ]);
    expect(kinds(samples({ bookingAutoConfirm: false, reminderLeadMin: null }))).toEqual([
      "requested",
      "confirmed",
      "declined",
      "changed",
      "cancelled",
    ]);
  });

  it("carries their own details, about a visit next week on their clock", () => {
    const [{ subject, html }] = samples({
      bookingAutoConfirm: true,
      name: "Test & Co.",
      phone: "(555) 010-1234",
      timeZone: "Asia/Tokyo",
    });
    expect(subject).toBe("You're booked: Blowout, Thu, Jun 25 at 2:00 PM");
    expect(html).toContain("Test &amp; Co.");
    expect(html).toContain("(555) 010-1234");
    expect(html).toContain("Japan");
  });

  it("follows their own rule for how late a booking can be changed", () => {
    const late = (bookingChangeNoticeMin: number) =>
      samples({ bookingAutoConfirm: true, bookingChangeNoticeMin })[0].html;
    expect(late(2880)).toContain("until Monday, June 22 at 2:00 PM");
    // The reminder comes after the last chance to change it.
    const reminder = samples({ reminderLeadMin: 1440, bookingChangeNoticeMin: 2880 }).at(-1)!;
    expect(reminder.html).toContain("To change it, contact");
  });

  it("works before a salon has a page, a service or anyone on its team", () => {
    const first = sampleEmails({
      settings: { ...DEMO_BUSINESS, slug: null, email: "", phone: "", address: "" },
      about: null,
      now: NOW,
    });
    expect(first.length).toBeGreaterThan(0);
    expect(first[0].html).toContain("Haircut");
  });
});
