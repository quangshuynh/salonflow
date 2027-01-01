import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { STAFF_TIME_PROBLEMS } from "@/features/scheduling/types";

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
    expect(await updateAppointmentStatus(id, "completed")).toEqual({});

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
      seenStartsAt: "2026-06-24T17:07:00.000Z",
      accepted: ANYWAY,
    });
    expect(moved).toEqual({ appointmentId: id });
    expect(await updateAppointmentStatus(id, "cancelled")).toEqual({});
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
    expect(await updateAppointmentStatus(request.id, "confirmed")).toEqual({});
    expect((await getOpenRequests()).map(({ id }) => id)).not.toContain(request.id);
  });

  it("applies the same rules as a real salon", async () => {
    const id = await book();
    expect((await updateAppointmentStatus(id, "completed")).error).toMatch(/Wednesday, June 24/);
    expect((await updateAppointmentStatus(id, "pending")).error).toMatch(/can't change/i);
    expect((await updateAppointmentStatus("apt-nobody", "cancelled")).error).toBe(
      "Appointment not found."
    );
    const stranger = { ...BOOKING, newCustomer: null, customerId: "cus-nobody", accepted: ANYWAY };
    expect((await createAppointment(stranger)).error).toMatch(/no longer available/);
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
