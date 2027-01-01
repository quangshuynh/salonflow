import { deflateRawSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import {
  applyChanges,
  decodeChanges,
  encodeChanges,
  historyOf,
  type DemoChange,
  type DemoChanges,
} from "@/features/demo/changes";
import { buildDemoSalon } from "@/features/demo/dataset";

const NOW = Date.parse("2026-06-16T20:00:00Z");
const HOUR = 3_600_000;

const salon = buildDemoSalon(NOW);
const upcoming = salon.appointments.find(
  ({ status, startsAt }) => status === "confirmed" && Date.parse(startsAt) > NOW + 24 * HOUR
)!;

function changes(...list: DemoChange[]): DemoChanges {
  return { since: NOW, list };
}

const BOOKED: DemoChange = {
  type: "book",
  when: NOW,
  id: "apt-visitor001",
  by: "customer",
  staff: "stf-2",
  service: "srv-1",
  startsAt: NOW + 48 * HOUR,
  status: "pending",
  customer: null,
  contact: { name: "Alex Visitor", email: "alex@example.com", phone: "555-0101" },
  requested: false,
  note: "Window seat, please",
  overlap: false,
};

describe("a visitor's changes", () => {
  it("adds their booking to the diary and them to the customer list", () => {
    const after = applyChanges(salon, changes(BOOKED), NOW);
    const booking = after.appointments.find(({ id }) => id === "apt-visitor001")!;
    const customer = after.customers.find(({ id }) => id === booking.customerId)!;

    expect(booking).toMatchObject({
      staffId: "stf-2",
      serviceId: "srv-1",
      status: "pending",
      source: "online",
      price: 55,
      staffRequested: false,
      contactName: "Alex Visitor",
      customerNote: "Window seat, please",
    });
    // 45 minutes, from the service rather than from the cookie.
    expect(Date.parse(booking.endsAt) - Date.parse(booking.startsAt)).toBe(45 * 60_000);
    expect(customer).toMatchObject({
      name: "Alex Visitor",
      email: "alex@example.com",
      totalVisits: 0,
      nextVisit: booking.startsAt,
    });
    expect(after.appointments).toHaveLength(salon.appointments.length + 1);
  });

  it("counts a completed visit in the customer's history", () => {
    const after = applyChanges(
      salon,
      changes(
        BOOKED,
        { type: "status", when: NOW + 1, id: BOOKED.id, by: "staff", from: "pending", to: "confirmed" },
        { type: "status", when: NOW + 2, id: BOOKED.id, by: "staff", from: "confirmed", to: "completed" }
      ),
      NOW + 50 * HOUR
    );
    const customer = after.customers.find(({ name }) => name === "Alex Visitor")!;
    expect(customer).toMatchObject({ totalVisits: 1, totalSpent: 55, nextVisit: null });
  });

  it("changes one of the salon's own appointments and nothing else", () => {
    const after = applyChanges(
      salon,
      changes({
        type: "move",
        when: NOW,
        id: upcoming.id,
        by: "staff",
        from: Date.parse(upcoming.startsAt),
        fromStaff: upcoming.staffId,
        startsAt: Date.parse(upcoming.startsAt) + HOUR,
        staff: upcoming.staffId,
        overlap: true,
      }),
      NOW
    );
    const moved = after.appointments.find(({ id }) => id === upcoming.id)!;
    expect(Date.parse(moved.startsAt)).toBe(Date.parse(upcoming.startsAt) + HOUR);
    expect(Date.parse(moved.endsAt)).toBe(Date.parse(upcoming.endsAt) + HOUR);
    expect(moved.overlapAllowed).toBe(true);

    const others = (list: typeof after.appointments) =>
      list.filter(({ id }) => id !== upcoming.id);
    expect(others(after.appointments)).toEqual(others(salon.appointments));
  });

  it("remembers that a visit was put back over somebody else's on purpose", () => {
    const back = {
      type: "status" as const,
      when: NOW + 1,
      id: BOOKED.id,
      by: "staff" as const,
      from: "no-show" as const,
      to: "confirmed" as const,
    };
    const allowed = (change: DemoChange) =>
      applyChanges(salon, changes({ ...BOOKED, overlap: false }, change), NOW + 2).appointments.find(
        ({ id }) => id === BOOKED.id
      )!.overlapAllowed;
    expect(allowed({ ...back, overlap: true })).toBe(true);
    expect(allowed(back)).toBe(false);
  });

  it("forgets who was asked for once the salon gives them somebody else", () => {
    const requested = { ...BOOKED, requested: true };
    const move = {
      type: "move" as const,
      when: NOW + 1,
      id: BOOKED.id,
      by: "staff" as const,
      from: BOOKED.startsAt,
      fromStaff: "stf-2",
      startsAt: BOOKED.startsAt + HOUR,
      staff: "stf-2",
      overlap: false,
    };
    const askedFor = (...list: DemoChange[]) =>
      applyChanges(salon, changes(...list), NOW + 2).appointments.find(
        ({ id }) => id === BOOKED.id
      )!.staffRequested;
    expect(askedFor(requested, move)).toBe(true);
    expect(askedFor(requested, { ...move, staff: "stf-5" })).toBeNull();
    expect(askedFor(requested, { ...move, by: "customer", staff: "stf-5", requested: true })).toBe(
      true
    );
    // Somebody who didn't mind still doesn't.
    expect(askedFor(BOOKED, { ...move, staff: "stf-5" })).toBe(false);
  });

  it("keeps a decision the visitor made, whatever would have happened next", () => {
    const cancelled = changes({
      type: "status",
      when: NOW,
      id: upcoming.id,
      by: "staff",
      from: "confirmed",
      to: "cancelled",
    });
    const muchLater = NOW + 30 * 24 * HOUR;
    const after = applyChanges(buildDemoSalon(muchLater, NOW), cancelled, muchLater);
    expect(after.appointments.find(({ id }) => id === upcoming.id)?.status).toBe("cancelled");
  });

  it("ignores changes to things that don't exist", () => {
    const after = applyChanges(
      salon,
      changes(
        { ...BOOKED, service: "srv-99" },
        { type: "status", when: NOW, id: "apt-nobody", by: "staff", from: "pending", to: "confirmed" }
      ),
      NOW
    );
    expect(after.appointments).toEqual(salon.appointments);
  });

  it("tells the story of an appointment, before and after the visitor", () => {
    const list = changes({
      type: "status",
      when: NOW,
      id: upcoming.id,
      by: "staff",
      from: "confirmed",
      to: "cancelled",
    });
    const history = historyOf(upcoming.id, list, NOW + HOUR);

    expect(history[0].kind).toBe("booked");
    expect(history.at(-1)).toMatchObject({
      kind: "status",
      actor: "staff",
      fromStatus: "confirmed",
      toStatus: "cancelled",
    });
    expect(history.map(({ createdAt }) => createdAt)).toEqual(
      history.map(({ createdAt }) => createdAt).sort()
    );
    expect(new Set(history.map(({ id }) => id)).size).toBe(history.length);
  });

  it("records a move that needs approving again as two events, like the database", () => {
    const history = historyOf(
      BOOKED.id,
      changes(
        { ...BOOKED, status: "confirmed" },
        {
          type: "move",
          when: NOW + 1,
          id: BOOKED.id,
          by: "customer",
          from: BOOKED.startsAt,
          fromStaff: "stf-2",
          startsAt: BOOKED.startsAt + HOUR,
          staff: "stf-5",
          overlap: false,
          reopened: true,
        }
      ),
      NOW + 2
    );
    expect(history.map(({ kind }) => kind)).toEqual(["booked", "moved", "status"]);
    expect(history[1]).toMatchObject({ fromStaffId: "stf-2", toStaffId: "stf-5" });
    expect(history[2]).toMatchObject({ fromStatus: "confirmed", toStatus: "pending" });
  });
});

describe("keeping changes in a cookie", () => {
  it("survives the round trip", () => {
    const list = changes(BOOKED);
    expect(decodeChanges(encodeChanges(list)!)).toEqual(list);
  });

  it("fits a good number of changes in one cookie, then says no", () => {
    let list = changes();
    let encoded = encodeChanges(list);
    let count = 0;
    while (encoded !== null && count < 500) {
      const { list: previous } = list;
      count += 1;
      list = changes(...previous, {
        ...BOOKED,
        id: `apt-${Math.random().toString(36).slice(2, 12)}`,
        startsAt: NOW + count * 7_777_000,
        contact: {
          name: `Visitor ${Math.random().toString(36).slice(2, 10)}`,
          email: `${Math.random().toString(36).slice(2, 10)}@example.com`,
          phone: `555-${1000 + count}`,
        },
      });
      encoded = encodeChanges(list);
      if (encoded) expect(encoded.length).toBeLessThanOrEqual(3800);
    }
    expect(count).toBeGreaterThan(20);
    expect(encoded).toBeNull();
  });

  it("never writes down what it couldn't read back", () => {
    const toggled = (index: number): DemoChange => ({
      type: "status",
      when: NOW,
      id: BOOKED.id,
      by: "staff",
      from: index % 2 ? "confirmed" : "cancelled",
      to: index % 2 ? "cancelled" : "confirmed",
    });
    // These take next to no room, so it isn't size that stops them.
    const many = changes(...Array.from({ length: 200 }, (_, index) => toggled(index)));
    expect(decodeChanges(encodeChanges(many)!)).toEqual(many);
    expect(encodeChanges(changes(...many.list, toggled(200)))).toBeNull();
  });

  it.each([
    ["nothing", undefined],
    ["an empty value", ""],
    ["noise", "not-a-real-cookie"],
    ["valid compression around something else", deflateRawSync("[1,2,3]").toString("base64url")],
    [
      "an unknown kind of change",
      deflateRawSync(JSON.stringify({ since: NOW, list: [{ type: "delete-everything" }] })).toString("base64url"),
    ],
  ])("starts afresh when given %s", (_, value) => {
    expect(decodeChanges(value)).toBeNull();
  });

  it("refuses to unpack a cookie that expands into something huge", () => {
    const bomb = deflateRawSync(Buffer.alloc(20_000_000, "a")).toString("base64url");
    const before = process.memoryUsage().arrayBuffers;
    expect(decodeChanges(bomb.slice(0, 3800))).toBeNull();
    expect(decodeChanges(bomb)).toBeNull();
    expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(5_000_000);
  });
});
