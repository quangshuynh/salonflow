import { describe, expect, it } from "vitest";

import {
  bookInDemo,
  cancelInDemo,
  demoBooking,
  demoSalonPage,
  demoSchedule,
  rescheduleInDemo,
} from "@/features/demo/booking";
import { applyChanges, type DemoChange } from "@/features/demo/changes";
import { buildDemoSalon, type DemoSalon } from "@/features/demo/dataset";
import { findAvailability } from "@/features/scheduling/availability";
import { MINUTE_MS } from "@/lib/time";

/** Tuesday 16 June 2026, 1 PM at the salon. */
const NOW = Date.parse("2026-06-16T20:00:00Z");
const salon = buildDemoSalon(NOW);
const TOKEN = "demo_token_0123456789012345678901234567890123";
const CONTACT = { name: "Alex Visitor", email: "alex@example.com", phone: "555-0101", note: "" };

function openings(state: DemoSalon, serviceId: string, staffId?: string) {
  const schedule = demoSchedule(state, serviceId)!;
  return findAvailability({
    ...schedule,
    staff: schedule.staff.filter((person) => !staffId || person.staffId === staffId),
    from: "2026-06-18",
    days: 14,
    now: NOW,
  }).flatMap(({ slots }) => slots);
}

function book(state: DemoSalon, overrides: Partial<Parameters<typeof bookInDemo>[1]> = {}) {
  return bookInDemo(
    state,
    {
      token: TOKEN,
      serviceId: "srv-1",
      staffId: null,
      startsAt: openings(state, "srv-1")[0].startsAt,
      price: 55,
      contact: CONTACT,
      ...overrides,
    },
    NOW
  );
}

function after(state: DemoSalon, ...changes: DemoChange[]): DemoSalon {
  return applyChanges(state, { since: NOW, list: changes }, NOW);
}

function accepted(result: ReturnType<typeof bookInDemo>): DemoChange {
  if (!("change" in result)) throw new Error(`not booked: ${JSON.stringify(result)}`);
  return result.change;
}

describe("the demo salon's public page", () => {
  it("shows only services somebody bookable performs", () => {
    const page = demoSalonPage(salon, NOW);
    expect(page.slug).toBe("glow-and-co");
    expect(page.services).toHaveLength(8);
    for (const person of page.staff) expect(person.serviceIds.length).toBeGreaterThan(0);
  });

  it("does not show why anyone is away", () => {
    expect(JSON.stringify(demoSalonPage(salon, NOW))).not.toMatch(/Dentist|Day off/);
  });
});

describe("booking in the demo", () => {
  it("takes the time it was offered, and then stops offering it", () => {
    const [slot] = openings(salon, "srv-7", "stf-3");
    const change = accepted(
      book(salon, { serviceId: "srv-7", staffId: "stf-3", price: 45, startsAt: slot.startsAt })
    );
    const booked = after(salon, change);

    expect(openings(booked, "srv-7", "stf-3")[0].startsAt).toBeGreaterThan(slot.startsAt);
    expect(book(booked, { serviceId: "srv-7", staffId: "stf-3", price: 45, startsAt: slot.startsAt, token: `${TOKEN}x` })).toEqual({
      refused: "slot_unavailable",
    });
  });

  it("gives an unspecific customer whoever has least booked that day", () => {
    const slot = openings(salon, "srv-1").find(({ staffIds }) => staffIds.length > 1)!;
    const change = accepted(book(salon, { startsAt: slot.startsAt }));
    const day = (iso: string) => iso.slice(0, 10);
    const load = (staffId: string) =>
      salon.appointments
        .filter(
          (a) =>
            a.staffId === staffId &&
            a.status !== "cancelled" &&
            a.status !== "no-show" &&
            day(a.startsAt) === day(new Date(slot.startsAt).toISOString())
        )
        .reduce((sum, a) => sum + Date.parse(a.endsAt) - Date.parse(a.startsAt), 0);

    if (change.type !== "book") throw new Error("not a booking");
    expect(slot.staffIds).toContain(change.staff);
    for (const other of slot.staffIds) expect(load(change.staff)).toBeLessThanOrEqual(load(other));
    expect(change.requested).toBe(false);
  });

  it("gives the same booking back when the same submission arrives twice", () => {
    const booked = after(salon, accepted(book(salon)));
    expect(book(booked)).toMatchObject({ existing: { status: "pending" } });
  });

  it("recognises a returning customer by email, without touching their details", () => {
    const emily = salon.customers.find(({ email }) => email === "emily.chen@example.com")!;
    const booked = after(
      salon,
      accepted(book(salon, { contact: { ...CONTACT, name: "Em", email: "EMILY.CHEN@example.com" } }))
    );
    const appointment = booked.appointments.find(({ contactName }) => contactName === "Em")!;
    expect(appointment.customerId).toBe(emily.id);
    expect(booked.customers.find(({ id }) => id === emily.id)?.name).toBe("Emily Chen");
  });

  it.each([
    ["a time off the grid", { startsAt: openings(salon, "srv-1")[0].startsAt + 5 * MINUTE_MS }, "slot_unavailable"],
    ["a time in the past", { startsAt: NOW - 60 * MINUTE_MS }, "slot_unavailable"],
    ["a price that isn't current", { price: 40 }, "price_changed"],
    ["a service that isn't on the menu", { serviceId: "srv-99" }, "service_unavailable"],
    ["someone who doesn't do it", { staffId: "stf-3" }, "slot_unavailable"],
    ["a token anyone could guess", { token: "short" }, "invalid_link"],
  ])("refuses %s", (_, overrides, refused) => {
    expect(book(salon, overrides)).toEqual({ refused });
  });

  it("stops one person from filling the diary", () => {
    let state = salon;
    const changes: DemoChange[] = [];
    for (let i = 0; i < 5; i += 1) {
      const slot = openings(state, "srv-3")[i * 3];
      changes.push(
        accepted(book(state, { serviceId: "srv-3", price: 40, startsAt: slot.startsAt, token: `${TOKEN}${i}` }))
      );
      state = after(salon, ...changes);
    }
    const slot = openings(state, "srv-3")[0];
    expect(
      book(state, { serviceId: "srv-3", price: 40, startsAt: slot.startsAt, token: `${TOKEN}z` })
    ).toEqual({ refused: "too_many_bookings" });
  });
});

describe("changing a booking in the demo", () => {
  const far = openings(salon, "srv-1").at(-1)!;
  const requested = after(salon, accepted(book(salon, { startsAt: far.startsAt })));

  it("shows the booking to whoever holds the link, and to nobody else", () => {
    expect(demoBooking(requested, TOKEN, NOW)).toMatchObject({
      status: "pending",
      contactName: "Alex Visitor",
      canChange: true,
      salon: { slug: "glow-and-co" },
    });
    expect(demoBooking(requested, `other_${TOKEN}`, NOW)).toBeNull();
  });

  it("cancels, and frees the time", () => {
    const result = cancelInDemo(requested, TOKEN, NOW);
    if (!("change" in result)) throw new Error("refused");
    const cancelled = applyChanges(requested, { since: NOW, list: [result.change] }, NOW);
    expect(demoBooking(cancelled, TOKEN, NOW)).toMatchObject({ status: "cancelled", canChange: false });
    expect(openings(cancelled, "srv-1").map(({ startsAt }) => startsAt)).toContain(far.startsAt);
    expect(cancelInDemo(cancelled, TOKEN, NOW)).toMatchObject({ existing: { status: "cancelled" } });
  });

  it("knows a no from the salon from a visit it called off", () => {
    const { id } = requested.appointments.find(({ contactName }) => contactName === "Alex Visitor")!;
    const change = (from: "pending" | "confirmed", to: "confirmed" | "cancelled"): DemoChange => ({
      type: "status",
      when: NOW,
      id,
      by: "staff",
      from,
      to,
    });
    const after = (...list: DemoChange[]) => {
      const changes = { since: NOW, list };
      return demoBooking({ ...applyChanges(requested, changes, NOW), changes }, TOKEN, NOW);
    };
    expect(after()?.cancellation).toBeNull();
    expect(after(change("pending", "cancelled"))?.cancellation).toBe("declined");
    expect(
      after(change("pending", "confirmed"), change("confirmed", "cancelled"))?.cancellation
    ).toBe("salon");
  });

  it("moves to another free time and asks the salon again", () => {
    const [slot] = openings(requested, "srv-1", "stf-5");
    const result = rescheduleInDemo(
      requested,
      { token: TOKEN, startsAt: slot.startsAt, staffId: "stf-5" },
      NOW
    );
    if (!("change" in result)) throw new Error("refused");
    const moved = applyChanges(requested, { since: NOW, list: [result.change] }, NOW);
    expect(demoBooking(moved, TOKEN, NOW)).toMatchObject({
      status: "pending",
      staff: { id: "stf-5" },
      staffRequested: true,
      startsAt: new Date(slot.startsAt).toISOString(),
    });
  });

  it("stays with the same person when it doesn't matter who, if they are free", () => {
    const { staffId } = requested.appointments.find(
      ({ contactName }) => contactName === "Alex Visitor"
    )!;
    const shared = openings(requested, "srv-1").filter(
      ({ staffIds }) => staffIds.includes(staffId) && staffIds.length > 1
    );
    expect(shared.length).toBeGreaterThan(5);
    for (const { startsAt } of shared) {
      const result = rescheduleInDemo(requested, { token: TOKEN, startsAt, staffId: null }, NOW);
      if ("existing" in result) continue;
      expect(result).toMatchObject({ change: { staff: staffId } });
    }
  });

  it("can be moved five times a day, not counting what the salon does", () => {
    const { id } = requested.appointments.find(({ contactName }) => contactName === "Alex Visitor")!;
    const moved = (by: "staff" | "customer", when: number): DemoChange => ({
      type: "move",
      when,
      id,
      by,
      from: far.startsAt,
      fromStaff: "stf-5",
      startsAt: far.startsAt,
      staff: "stf-5",
      overlap: false,
    });
    const move = (...list: DemoChange[]) =>
      rescheduleInDemo(
        { ...requested, changes: { since: NOW, list } },
        { token: TOKEN, startsAt: openings(requested, "srv-1")[0].startsAt, staffId: null },
        NOW
      );

    const earlier = NOW - 60 * MINUTE_MS;
    const four = Array.from({ length: 4 }, () => moved("customer", earlier));
    expect(move(...four, moved("staff", earlier))).toHaveProperty("change");
    expect(move(...four, moved("customer", earlier))).toEqual({ refused: "too_many_changes" });
    expect(move(...four, moved("customer", NOW - 1441 * MINUTE_MS))).toHaveProperty("change");
    expect(move(...four, { ...moved("customer", earlier), id: "apt-other" })).toHaveProperty("change");
  });

  it("may overlap its own old time", () => {
    const appointment = requested.appointments.find(({ contactName }) => contactName === "Alex Visitor")!;
    const later = Date.parse(appointment.startsAt) - 15 * MINUTE_MS;
    const others = requested.appointments.filter(({ id }) => id !== appointment.id);
    const wouldFit = openings({ ...requested, appointments: others }, "srv-1", appointment.staffId).some(
      ({ startsAt }) => startsAt === later
    );
    expect(
      "change" in rescheduleInDemo(requested, { token: TOKEN, startsAt: later, staffId: appointment.staffId }, NOW)
    ).toBe(wouldFit);
    expect(wouldFit).toBe(true);
  });

  it("holds a confirmed booking to the notice period, but not a request", () => {
    const confirm: DemoChange = {
      type: "status",
      when: NOW,
      id: requested.appointments.find(({ contactName }) => contactName === "Alex Visitor")!.id,
      by: "staff",
      from: "pending",
      to: "confirmed",
    };
    const confirmed = applyChanges(requested, { since: NOW, list: [confirm] }, NOW);
    const twoHoursBefore = far.startsAt - 120 * MINUTE_MS;

    expect(cancelInDemo(confirmed, TOKEN, twoHoursBefore)).toEqual({ refused: "too_late" });
    expect("change" in cancelInDemo(requested, TOKEN, twoHoursBefore)).toBe(true);
    expect(cancelInDemo(requested, TOKEN, far.startsAt + 1)).toEqual({ refused: "not_changeable" });
    expect(cancelInDemo(requested, `other_${TOKEN}`, NOW)).toEqual({ refused: "booking_not_found" });
  });
});
