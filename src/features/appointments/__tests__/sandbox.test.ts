import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { STAFF_TIME_PROBLEMS, type StaffTimeProblem } from "@/features/scheduling/types";
import type { AppointmentStatus } from "@/types";

/** The salon's own actions in the demo, where changes stay in one browser. */

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers(),
}));

const { createClient } = await import("@/lib/db/server");
const { getAppointment, getAppointmentHistory, getOpenRequests, searchAppointments } =
  await import("@/features/appointments/queries");
const { createAppointment, moveAppointment, saveAppointmentNote, updateAppointmentStatus } =
  await import("@/features/appointments/actions");
const { searchCustomers } = await import("@/features/customers/queries");
const { getReport } = await import("@/features/analytics/queries");
const { resetDemo } = await import("@/features/demo/actions");

/** A Tuesday, 1 PM in the demo salon. */
const NOW = Date.parse("2026-06-16T20:00:00Z");
/** Mai Tran does this one, and works Wednesdays. */
const BOOKING = {
  customerId: "",
  newCustomer: { name: "Nia New", email: "nia@example.com", phone: "555-010-0199" },
  staffId: "stf-1",
  serviceId: "srv-1",
  date: "2026-06-24",
  time: "10:07",
};

beforeEach(() => {
  jar.clear();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
  vi.stubEnv("SALONFLOW_DEMO_CLOCK", "");
});

afterEach(() => {
  expect(createClient).not.toHaveBeenCalled();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const ANYWAY = [...STAFF_TIME_PROBLEMS];

/** Books somebody new, over whatever happens to be there. */
async function book(details: Partial<typeof BOOKING> = {}): Promise<string> {
  const result = await createAppointment({ ...BOOKING, ...details, accepted: ANYWAY });
  expect(result.error).toBeUndefined();
  return result.appointmentId!;
}

/** Changes an appointment as it stands. */
async function change(id: string, status: AppointmentStatus, accepted?: StaffTimeProblem[]) {
  const { status: from, startsAt, staffId } = (await getAppointment(id))!;
  const seen = { status: from, startsAt, staffId };
  return updateAppointmentStatus({ appointmentId: id, status, seen, accepted });
}

describe("the salon's own actions in the demo", () => {
  it("books somebody new, who then has a customer record", async () => {
    const id = await book();
    expect(await getAppointment(id)).toMatchObject({
      status: "confirmed",
      source: "staff",
      startsAt: "2026-06-24T17:07:00.000Z",
      customer: { name: "Nia New", email: "nia@example.com" },
    });
    const { customers } = await searchCustomers({ text: "nia@" });
    expect(customers).toMatchObject([{ name: "Nia New", nextVisit: "2026-06-24T17:07:00.000Z" }]);
  });

  it("books somebody who gives only a name", async () => {
    const id = await book({ newCustomer: { name: "Bo", email: "", phone: "" } });
    expect(await getAppointment(id)).toMatchObject({ customer: { name: "Bo", email: "" } });
  });

  it("carries a visit through to the customer's record and the report", async () => {
    const before = await getReport(7);
    const id = await book({ date: "2026-06-16", time: "11:00" });
    expect(await change(id, "completed")).toEqual({ appointmentId: id });

    const { price } = (await getAppointment(id))!;
    const after = await getReport(7);
    expect(after.totals.completed).toBe(before.totals.completed + 1);
    expect(after.totals.revenue).toBeCloseTo(before.totals.revenue + price);
    const { customers } = await searchCustomers({ text: "nia@" });
    expect(customers).toMatchObject([{ totalVisits: 1, totalSpent: price }]);
  });

  it("keeps a history of what was done", async () => {
    const id = await book();
    const moved = await moveAppointment({
      appointmentId: id,
      staffId: "stf-1",
      date: "2026-06-25",
      time: "15:00",
      seen: { status: "confirmed", startsAt: "2026-06-24T17:07:00.000Z", staffId: "stf-1" },
      accepted: ANYWAY,
    });
    expect(moved).toEqual({ appointmentId: id });
    expect(await change(id, "cancelled")).toEqual({ appointmentId: id });
    expect((await getAppointmentHistory(id)).map(({ kind, actor }) => [kind, actor])).toEqual([
      ["booked", "staff"],
      ["moved", "staff"],
      ["status", "staff"],
    ]);
  });

  it("answers a request made online", async () => {
    // The day before, everything had been answered.
    vi.setSystemTime(NOW + 86_400_000);
    const [request] = await getOpenRequests();
    expect(request.source).toBe("online");
    expect(await change(request.id, "confirmed")).toEqual({ appointmentId: request.id });
    expect((await getOpenRequests()).map(({ id }) => id)).not.toContain(request.id);
  });

  it("applies the same rules as a real salon", async () => {
    const id = await book();
    expect((await change(id, "completed")).error).toMatch(/Wednesday, June 24/);
    expect((await change(id, "pending")).error).toMatch(/can't change/i);
    const seen = { status: "pending" as const, startsAt: "2026-06-24T17:07:00Z", staffId: "stf-1" };
    const withdrawn = { appointmentId: id, status: "cancelled" as const, seen };
    expect((await updateAppointmentStatus(withdrawn)).changed).toBe(true);
    expect((await updateAppointmentStatus({ ...withdrawn, appointmentId: "apt-nobody" })).error).toBe(
      "Appointment not found."
    );
    const stranger = { ...BOOKING, newCustomer: null, customerId: "cus-nobody", accepted: ANYWAY };
    expect((await createAppointment(stranger)).error).toMatch(/no longer available/);
  });

  it("asks before putting back a no-show whose time has been given away", async () => {
    const id = await book({ date: "2026-06-16", time: "11:00" });
    expect(await change(id, "no-show")).toEqual({ appointmentId: id });
    const newCustomer = { ...BOOKING.newCustomer, name: "Bea Brown", email: "bea@example.com" };
    await book({ date: "2026-06-16", time: "11:15", newCustomer });

    expect((await change(id, "confirmed")).warning?.message).toMatch(
      /^Mai Tran already has .*Bea Brown, 11:15 AM/
    );
    expect(await change(id, "confirmed", ["busy"])).toEqual({ appointmentId: id });
    expect(await getAppointment(id)).toMatchObject({ status: "confirmed", overlapAllowed: true });
  });

  it("remembers as long a note as a real salon does", async () => {
    const first = await book();
    const result = await createAppointment({
      ...BOOKING,
      newCustomer: { ...BOOKING.newCustomer, email: "bea@example.com" },
      note: "Loves a long chat. ".repeat(52).trim(),
      accepted: ANYWAY,
    });
    expect((await getAppointment(result.appointmentId!))?.staffNote).toHaveLength(987);
    expect(await getAppointment(first)).not.toBeNull();
  });

  it("remembers a note", async () => {
    const id = await book();
    expect(await saveAppointmentNote(id, "Prefers tea")).toEqual({});
    expect((await getAppointment(id))?.staffNote).toBe("Prefers tea");
  });

  it("says when it is full, and keeps what it has", async () => {
    // Random text doesn't compress, so this fills the cookie quickly.
    const long = (seed: number) =>
      Array.from({ length: 900 }, (_, i) =>
        String.fromCharCode(33 + ((i * 7919 + seed * 104_729 + ((i * i * seed) % 97)) % 90))
      ).join("");
    const id = await book();
    let refusal: string | undefined;
    for (let seed = 1; seed < 40 && !refusal; seed += 1) {
      refusal = (await saveAppointmentNote(id, long(seed))).error;
    }
    expect(refusal).toMatch(/reset it/i);
    expect(await getAppointment(id)).not.toBeNull();
  });

  it("starts over when asked", async () => {
    const id = await book();
    expect(await resetDemo()).toEqual({});
    expect(await getAppointment(id)).toBeNull();
    expect(jar.size).toBe(0);
  });

  it("finds appointments a page at a time", async () => {
    const search = { when: "past", status: null, staffId: null, text: "" } as const;
    const first = await searchAppointments({ ...search, page: 1 });
    const second = await searchAppointments({ ...search, page: 2 });
    expect(first.appointments).toHaveLength(first.pageSize);
    expect(first.total).toBeGreaterThan(1000);
    expect(first.appointments[0].startsAt > second.appointments[0].startsAt).toBe(true);
    const ids = new Set([...first.appointments, ...second.appointments].map(({ id }) => id));
    expect(ids.size).toBe(first.pageSize * 2);
  });
});
