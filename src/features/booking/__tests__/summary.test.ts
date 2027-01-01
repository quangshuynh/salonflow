import { describe, expect, it } from "vitest";

import { bookingSummary, promisedChanges } from "@/features/booking/summary";
import type { Booking } from "@/features/booking/types";

const NOW = Date.parse("2026-06-16T20:00:00Z");

const CONFIRMED: Booking = {
  status: "confirmed",
  startsAt: "2026-06-22T16:00:00.000Z",
  endsAt: "2026-06-22T17:00:00.000Z",
  price: 55,
  contactName: "Grace",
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
    phone: "(555) 010-2000",
    address: null,
    timeZone: "America/Los_Angeles",
    acceptingBookings: true,
    changeNoticeMin: 1440,
    maxAdvanceDays: 60,
  },
};
const PENDING: Booking = { ...CONFIRMED, status: "pending" };
const CANCELLED: Booking = {
  ...CONFIRMED,
  status: "cancelled",
  canChange: false,
  cancellation: "customer",
};
const after = (booking: Booking) => Date.parse(booking.endsAt) + 60_000;

describe("what someone reads about their booking", () => {
  it("never calls a request booked while the salon hasn't answered", () => {
    for (const news of [null, "booked", "moved"] as const) {
      const { title, text } = bookingSummary(PENDING, { now: NOW, news });
      expect(title).not.toMatch(/booked|confirmed$/i);
      expect(text).toContain("Glow & Co.");
      expect(text).toMatch(/held/);
    }
  });

  it("ends its sentences once, whatever the salon is called", () => {
    const paused = { ...CONFIRMED, salon: { ...CONFIRMED.salon, acceptingBookings: false } };
    const locked = { ...CONFIRMED, canChange: false };
    const declined: Booking = { ...CANCELLED, cancellation: "declined" };
    const byThem: Booking = { ...CANCELLED, cancellation: "salon" };
    for (const booking of [CONFIRMED, PENDING, paused, locked, CANCELLED, declined, byThem]) {
      for (const now of [NOW, after(booking)]) {
        expect(JSON.stringify(bookingSummary(booking, { now, news: null }))).not.toContain("..");
      }
    }
  });

  it("tells somebody who is waiting how they'll hear", () => {
    const waiting = (emailed: boolean) =>
      bookingSummary(PENDING, { now: NOW, news: "booked", emailed }).text;
    expect(waiting(true)).toMatch(/by email/);
    expect(waiting(false)).toMatch(/open this page again/i);
    expect(waiting(false)).not.toMatch(/email/);
  });

  it("doesn't pass an earlier booking off as what was just asked for", () => {
    for (const booking of [CONFIRMED, PENDING]) {
      const { title, text, canMove } = bookingSummary(booking, { now: NOW, news: "earlier" });
      expect(title).toMatch(/already/);
      expect(text).toMatch(/earlier try/);
      expect(text).toMatch(/after that wasn't booked/);
      expect(canMove).toBe(true);
    }
  });

  it("says who called it off, and doesn't blame the customer for a no", () => {
    const { text } = bookingSummary(CANCELLED, { now: NOW, news: null });
    expect(text).toMatch(/^Glow & Co\. can see that/);

    const byThem = bookingSummary({ ...CANCELLED, cancellation: "salon" }, { now: NOW, news: null });
    expect(byThem.text).toMatch(/^Glow & Co\. cancelled it/);
    expect(byThem.text).toContain("contact them");

    const no = bookingSummary({ ...CANCELLED, cancellation: "declined" }, { now: NOW, news: null });
    expect(no.title).toBe("Your request was declined");
    expect(no.text).toMatch(/^Glow & Co\. can't take you at this time/);
    expect(no.text).toContain("pick another time");
  });

  it("sends nobody to pick another time while there is nowhere to pick one", () => {
    const paused = { ...CONFIRMED.salon, acceptingBookings: false };
    const declined: Booking = { ...CANCELLED, cancellation: "declined", salon: paused };
    const unanswered: Booking = { ...PENDING, canChange: false, salon: paused };
    for (const booking of [declined, unanswered]) {
      const { text } = bookingSummary(booking, { now: after(booking), news: null });
      expect(text).toMatch(/contact them/i);
      expect(text).not.toMatch(/pick another/);
    }
  });

  it("says until when it can be changed, on the salon's clock", () => {
    const summary = bookingSummary(CONFIRMED, { now: NOW, news: null });
    expect(summary).toMatchObject({ title: "You're booked", canMove: true, canCancel: true });
    expect(summary.terms).toBe(
      "You can move or cancel it here until Sunday, June 21 at 9:00 AM."
    );
  });

  it("promises the link by email only where email reaches people", () => {
    const link = (emailed?: boolean) =>
      bookingSummary(CONFIRMED, { now: NOW, news: "booked", emailed }).aboutLink;
    // Without a word about it, nobody is told to expect anything.
    for (const quiet of [link(), link(false)]) expect(quiet).toMatch(/nobody will send it/);
    expect(link(true)).toMatch(/in the email/);
    expect(link(true)).not.toMatch(/nobody will send it/);
  });

  it("has nothing to say about the link once it leads nowhere", () => {
    expect(bookingSummary(CANCELLED, { now: NOW, news: null }).aboutLink).toBeNull();
    expect(bookingSummary(CONFIRMED, { now: after(CONFIRMED), news: null }).aboutLink).toBeNull();
  });

  it("names no deadline for a request, which can be withdrawn until it starts", () => {
    const { terms } = bookingSummary(PENDING, { now: NOW, news: null });
    expect(terms).toBe("You can move or cancel it here until it starts.");
  });

  it("sends people to the salon once it's too late to change it here", () => {
    const late = { ...CONFIRMED, canChange: false };
    const summary = bookingSummary(late, { now: NOW, news: null });
    expect(summary).toMatchObject({ canMove: false, canCancel: false, upcoming: true });
    expect(summary.terms).toMatch(/too close/);
    expect(summary.terms).toContain("Contact Glow & Co.");
  });

  it("can still cancel, but not move, while the salon has paused booking", () => {
    const paused = { ...CONFIRMED, salon: { ...CONFIRMED.salon, acceptingBookings: false } };
    const summary = bookingSummary(paused, { now: NOW, news: null });
    expect(summary).toMatchObject({ canMove: false, canCancel: true });
    expect(summary.terms).toMatch(/^You can cancel it here until .* To move it, contact/);
    expect(bookingSummary({ ...paused, status: "cancelled" }, { now: NOW, news: null }).canRebook).toBe(
      false
    );
  });

  it("offers another once this one is over, and nothing else", () => {
    const over = [
      { ...CONFIRMED, status: "completed" as const },
      { ...CONFIRMED, status: "no-show" as const },
      CANCELLED,
      CONFIRMED,
      PENDING,
    ];
    for (const booking of over) {
      const summary = bookingSummary(
        { ...booking, canChange: false },
        { now: after(booking), news: null }
      );
      expect(summary).toMatchObject({
        canMove: false,
        canCancel: false,
        canRebook: true,
        upcoming: false,
        terms: null,
      });
      expect(summary.title).not.toBe("You're booked");
    }
  });

  it("helps somebody who is running late, rather than telling them it's over", () => {
    const { title, text } = bookingSummary(
      { ...CONFIRMED, canChange: false },
      { now: Date.parse(CONFIRMED.startsAt) + 10 * 60_000, news: null }
    );
    expect(title).toBe("This appointment has started");
    expect(text).toContain("running late");
  });

  it("owns up when a request was never answered", () => {
    const { title, text } = bookingSummary(
      { ...PENDING, canChange: false },
      { now: after(PENDING), news: null }
    );
    expect(title).toBe("This request was never confirmed");
    expect(text).toContain("Glow & Co.");
  });

  it("treats a cancelled appointment as over, even though its time is still to come", () => {
    const summary = bookingSummary(CANCELLED, { now: NOW, news: null });
    expect(summary).toMatchObject({ upcoming: false, canRebook: true });
    expect(summary.title).toMatch(/cancelled/);
  });
});

describe("what someone is promised before they book", () => {
  const HOUR = 3_600_000;
  const promised = (hoursAhead: number, changeNoticeMin = 1440) =>
    promisedChanges(new Date(NOW + hoursAhead * HOUR).toISOString(), changeNoticeMin, NOW);

  it("names the deadline while it is still to come", () => {
    expect(promised(72)).toMatch(/You can move or cancel it online until 24 hours before/);
  });

  it("promises no changes that will be refused", () => {
    expect(promised(5)).toMatch(/can't be moved or cancelled online/);
    expect(promised(5)).toMatch(/24 hours/);
    expect(promised(5)).toMatch(/contact the salon/i);
  });

  it("lets people change their minds until it starts, where the salon does", () => {
    expect(promised(1, 0)).toBe("You can move or cancel it online until it starts.");
  });
});
