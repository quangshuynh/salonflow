import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AppointmentJoinedRow } from "@/lib/db/mappers";
import { recordingClient, rows, type Answer } from "@/test/recording-client";
import { appointmentRow, businessRow, customerRow, IDS, serviceRow, staffRow } from "@/test/rows";
import type { AppointmentStatus } from "@/types";

/**
 * How the appointment data path interprets the database's answers. That RLS
 * and the composite foreign keys actually produce those answers — zero rows
 * for another tenant's appointment, 23503 for another tenant's customer — is
 * proven against real PostgreSQL in supabase/tests/20_appointments_test.sql.
 */

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));

const { revalidatePath } = await import("next/cache");
const { createClient } = await import("@/lib/db/server");
const {
  getAppointmentsBetween,
  getAppointmentsOn,
  getOpenRequests,
  getTodaysAppointments,
  searchAppointments,
} = await import("@/features/appointments/queries");
const {
  createAppointment,
  getFreeTimes,
  loadAppointment,
  moveAppointment,
  saveAppointmentNote,
  updateAppointmentStatus,
} = await import("@/features/appointments/actions");

const supabase = vi.mocked(createClient);
const revalidate = vi.mocked(revalidatePath);

/** A Tuesday, 1 PM in Los Angeles. */
const NOW = Date.parse("2026-06-16T20:00:00Z");
/** Thursday at 10 AM there. */
const BOOKING = {
  customerId: IDS.customer,
  staffId: IDS.staff,
  serviceId: IDS.service,
  date: "2026-06-18",
  time: "10:00",
};
const OPEN_DAILY = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  starts_min: 540,
  ends_min: 1080,
}));

/** A salon open 9 to 6 every day with one stylist and nothing booked. */
const salon = {
  businesses: { data: businessRow(), error: null },
  services: rows([serviceRow()]),
  staff: rows([staffRow()]),
  business_hours: rows(OPEN_DAILY),
  staff_hours: rows([]),
  staff_breaks: rows([]),
  staff_time_off: rows([]),
  business_closures: rows([]),
  profiles: { data: { business_id: IDS.business }, error: null },
};
const NONE = rows([]);
const SAVED: Answer = { data: { id: IDS.appointment }, error: null };

function connect(answers: Record<string, Answer | Answer[]>) {
  const connection = recordingClient({ ...salon, ...answers });
  supabase.mockResolvedValue(connection.client);
  return connection;
}

beforeEach(() => {
  supabase.mockReset();
  revalidate.mockReset();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  // Raw database errors are logged server-side by design; keep output quiet.
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// ── Reads ───────────────────────────────────────────────────────────────

describe("reads", () => {
  it("maps the database's rows and leaves tenant scoping to RLS", async () => {
    const { calls } = connect({ appointments: rows([appointmentRow()]) });

    const [found] = await getAppointmentsBetween(NOW, NOW + 86_400_000);

    expect(found).toMatchObject({
      id: IDS.appointment,
      price: 55,
      customer: { name: "Alice Anders" },
      staff: { initials: "SA" },
      service: { name: "Cut" },
    });
    // No application-side business filter: the query returns whatever the
    // caller's policies allow, so a forged filter could never widen it.
    expect(calls.some((c) => c.method === "eq")).toBe(false);
  });

  it("shows what was charged, whatever the service costs now", async () => {
    connect({
      appointments: rows([
        appointmentRow({ price_cents: 4550, service: serviceRow({ price_cents: 9900 }) }),
      ]),
    });
    const [found] = await getAppointmentsBetween(NOW, NOW + 86_400_000);
    expect(found.price).toBe(45.5);
  });

  it("asks for a day on the salon's calendar, wherever the server is", async () => {
    const midnight = Date.parse("2026-06-18T07:00:00Z");
    const at = (id: string, minutes: number) =>
      appointmentRow({
        id,
        starts_at: new Date(midnight + minutes * 60_000).toISOString(),
        ends_at: new Date(midnight + (minutes + 45) * 60_000).toISOString(),
      });
    const { calls } = connect({ appointments: rows([at("the night before", -15), at("first", 0)]) });
    expect((await getAppointmentsOn("2026-06-18")).map(({ id }) => id)).toEqual(["first"]);
    expect(calls.find(({ method }) => method === "lt")?.args).toEqual([
      "starts_at",
      "2026-06-19T07:00:00.000Z",
    ]);
  });

  it("surfaces a failed read rather than falling back to demo data", async () => {
    connect({ appointments: { data: null, error: { message: "boom" } } });
    await expect(getAppointmentsBetween(NOW, NOW + 1)).rejects.toMatchObject({ message: "boom" });
    await expect(getTodaysAppointments()).rejects.toMatchObject({ message: "boom" });
  });

  it("doesn't put last night's late visit among today's", async () => {
    const visits = [
      { id: "last night", starts_at: "2026-06-16T06:30:00Z", ends_at: "2026-06-16T07:30:00Z" },
      { id: "this morning", starts_at: "2026-06-16T17:00:00Z", ends_at: "2026-06-16T18:00:00Z" },
    ];
    connect({ appointments: rows(visits.map(appointmentRow)) });
    expect((await getTodaysAppointments()).map(({ id }) => id)).toEqual(["this morning"]);
  });

  it("tells somebody's first visit from a regular's next one", async () => {
    const regular = customerRow({ id: "c2222222-2222-4222-8222-222222222222", name: "Regular" });
    const starts_at = "2026-06-18T17:00:00+00:00";
    connect({
      appointments: rows([
        appointmentRow({ status: "pending", starts_at }),
        appointmentRow({
          status: "pending",
          starts_at,
          customer: regular,
          customer_id: regular.id,
        }),
      ]),
      customer_stats: rows([
        { customer_id: regular.id, first_visit: "2024-03-02T18:00:00+00:00" },
        { customer_id: IDS.customer, first_visit: starts_at },
      ]),
    });
    const requests = await getOpenRequests();
    expect(requests.map(({ customer, isFirstVisit }) => [customer.name, isFirstVisit])).toEqual([
      ["Alice Anders", true],
      ["Regular", false],
    ]);
  });

  it("shows the last page to somebody who asks for one past the end", async () => {
    const search = { when: "upcoming", status: null, staffId: null, text: "" } as const;
    const pastTheEnd: Answer = { data: null, error: { code: "PGRST103", message: "" }, count: null };
    const { calls } = connect({
      appointments: [
        pastTheEnd,
        { data: [], error: null, count: 57 },
        { data: [appointmentRow()], error: null, count: 57 },
      ],
    });
    expect(await searchAppointments({ ...search, page: 9 })).toMatchObject({
      appointments: [{ id: IDS.appointment }],
      total: 57,
      page: 3,
    });
    expect(calls.filter(({ method }) => method === "range").at(-1)?.args).toEqual([50, 74]);

    connect({ appointments: [pastTheEnd, { data: [], error: null, count: 0 }] });
    expect(await searchAppointments({ ...search, page: 9 })).toMatchObject({
      appointments: [],
      total: 0,
      page: 1,
    });
  });

  it("finds what nobody has marked yet, whether or not it was ever confirmed", async () => {
    const { calls } = connect({ appointments: NONE });
    await searchAppointments({ when: "past", status: "open", staffId: null, text: "", page: 1 });
    expect(calls.find(({ method }) => method === "in")?.args).toEqual([
      "status",
      ["pending", "confirmed"],
    ]);
  });

  it("keeps today in the upcoming list until the day is over", async () => {
    const { calls } = connect({ appointments: NONE });
    await searchAppointments({ when: "upcoming", status: null, staffId: null, text: "", page: 1 });
    expect(calls.find(({ method }) => method === "gte")?.args).toEqual([
      "starts_at",
      "2026-06-16T07:00:00.000Z",
    ]);
  });
});

// ── Booking ─────────────────────────────────────────────────────────────

describe("createAppointment", () => {
  it("writes the tenant from the caller's profile, never from the request", async () => {
    const { written } = connect({ appointments: [NONE, SAVED] });

    const forged = {
      ...BOOKING,
      businessId: IDS.otherBusiness,
      business_id: IDS.otherBusiness,
    };
    expect(await createAppointment(forged)).toEqual({ appointmentId: IDS.appointment });

    const [payload] = written("appointments", "insert");
    expect(payload.business_id).toBe(IDS.business);
    expect(Object.values(payload)).not.toContain(IDS.otherBusiness);
    // End time is derived from the service, not supplied by the client.
    expect(
      Date.parse(payload.ends_at as string) - Date.parse(payload.starts_at as string)
    ).toBe(45 * 60_000);
    expect(revalidate).toHaveBeenCalledWith("/appointments");
  });

  it("reads the time off the salon's clock, not the server's", async () => {
    const { written } = connect({ appointments: [NONE, SAVED] });
    await createAppointment(BOOKING);
    expect(written("appointments", "insert")[0].starts_at).toBe("2026-06-18T17:00:00.000Z");
  });

  it("explains a time the clocks skip instead of quietly moving it", async () => {
    vi.setSystemTime(Date.parse("2026-03-01T20:00:00Z"));
    const { written } = connect({ appointments: [NONE, SAVED] });
    const result = await createAppointment({ ...BOOKING, date: "2026-03-08", time: "02:30" });
    expect(result.error).toMatch(/clocks go forward/i);
    expect(written("appointments", "insert")).toHaveLength(0);
  });

  it("takes a walk-in that started earlier today, but nothing before today", async () => {
    connect({ appointments: [NONE, SAVED] });
    expect((await createAppointment({ ...BOOKING, date: "2026-06-16", time: "12:45" })).error).toBeUndefined();
    connect({ appointments: [NONE, SAVED] });
    expect((await createAppointment({ ...BOOKING, date: "2026-06-15" })).error).toMatch(/passed/);
  });

  it("refuses a service it cannot see without attempting the insert", async () => {
    // Another tenant's service is filtered out by RLS: the lookup returns
    // nothing, exactly as for a service that was deleted.
    const { written } = connect({ services: NONE });

    const result = await createAppointment(BOOKING);

    expect(result.error).toBe("Selected service no longer exists.");
    expect(written("appointments", "insert")).toHaveLength(0);
    expect(revalidate).not.toHaveBeenCalled();
  });

  it("books nobody who has left, and nothing that is off the menu", async () => {
    const gone = connect({ staff: rows([staffRow({ is_active: false })]) });
    expect((await createAppointment(BOOKING)).error).toBe(
      "Stylist A no longer works here, so they can't be booked."
    );
    expect(gone.written("appointments", "insert")).toHaveLength(0);

    const retired = connect({ services: rows([serviceRow({ is_active: false })]) });
    expect((await createAppointment(BOOKING)).error).toBe("Cut is no longer on the menu.");
    expect(retired.written("appointments", "insert")).toHaveLength(0);
  });

  it("reports a cross-tenant customer or staff reference without leaking schema details", async () => {
    // What the composite foreign key raises for a customer or staff member
    // outside the caller's business — or one that doesn't exist at all.
    connect({
      appointments: [
        NONE,
        {
          data: null,
          error: {
            code: "23503",
            message:
              'insert or update on table "appointments" violates foreign key constraint "appointments_customer_fkey"',
          },
        },
      ],
    });

    const result = await createAppointment(BOOKING);

    expect(result.error).toMatch(/no longer available/i);
    expect(result.error).not.toMatch(/foreign key|constraint|appointments_|tenant|business/i);
    expect(revalidate).not.toHaveBeenCalled();
  });

  it("reports an RLS refusal as a failure, not a success", async () => {
    connect({
      appointments: [
        NONE,
        {
          data: null,
          error: {
            code: "42501",
            message: 'new row violates row-level security policy for table "appointments"',
          },
        },
      ],
    });

    const result = await createAppointment(BOOKING);

    expect(result.error).toBeTruthy();
    expect(result.error).not.toMatch(/row-level|policy|appointments/i);
    expect(revalidate).not.toHaveBeenCalled();
  });

  it("hides an unexpected database error behind an actionable message", async () => {
    connect({
      services: { data: null, error: { code: "08006", message: "connection to 10.0.0.5 lost" } },
    });

    const result = await createAppointment(BOOKING);

    expect(result.error).toMatch(/try again/i);
    expect(result.error).not.toMatch(/10\.0\.0\.5|connection/);
  });

  it("returns an error, rather than throwing, when the caller has no tenant", async () => {
    // Signed in, but no profile row — e.g. onboarding never completed.
    const { written } = connect({
      profiles: { data: null, error: null },
      appointments: [NONE, SAVED],
    });

    const result = await createAppointment(BOOKING);

    expect(result.error).toMatch(/business/i);
    expect(written("appointments", "insert")).toHaveLength(0);
  });

  it("returns an error when the tenant lookup itself fails", async () => {
    const { written } = connect({
      profiles: { data: null, error: { message: "JWT expired" } },
      appointments: [NONE, SAVED],
    });

    const result = await createAppointment(BOOKING);

    expect(result.error).toBeTruthy();
    expect(result.error).not.toMatch(/JWT/);
    expect(written("appointments", "insert")).toHaveLength(0);
  });

  it("rejects malformed reference ids before opening a connection", async () => {
    const result = await createAppointment({ ...BOOKING, customerId: "cus_1" });

    expect(result.error).toBe("Check the form for errors.");
    expect(supabase).not.toHaveBeenCalled();
  });
});

describe("booking at an awkward time", () => {
  const clash = rows([
    appointmentRow({
      id: "a2222222-2222-4222-8222-222222222222",
      customer: customerRow({ name: "Bea Brown" }),
    }),
  ]);

  it("names what is in the way and writes nothing", async () => {
    const { written } = connect({ appointments: [clash, SAVED] });
    const result = await createAppointment({ ...BOOKING, time: "10:30" });
    expect(result.warning).toEqual({
      problems: ["busy"],
      message: "Stylist A already has Bea Brown, 10:00 – 10:45 AM.",
    });
    expect(written("appointments", "insert")).toHaveLength(0);
    expect(revalidate).not.toHaveBeenCalled();
  });

  it("books anyway once that has been accepted", async () => {
    const { written } = connect({ appointments: [clash, SAVED] });
    const result = await createAppointment({ ...BOOKING, time: "10:30", accepted: ["busy"] });
    expect(result).toEqual({ appointmentId: IDS.appointment });
    expect(written("appointments", "insert")[0].overlap_allowed).toBe(true);
  });

  it("asks again when the problem isn't the one that was accepted", async () => {
    const { written } = connect({ appointments: [clash, SAVED] });
    const result = await createAppointment({ ...BOOKING, time: "10:30", accepted: ["break"] });
    expect(result.warning?.problems).toEqual(["busy"]);
    expect(written("appointments", "insert")).toHaveLength(0);
  });

  it("does not hold a double booking open when the problem was only the hours", async () => {
    const { written } = connect({ appointments: [NONE, SAVED] });
    await createAppointment({ ...BOOKING, time: "18:30", accepted: ["outside-hours"] });
    expect(written("appointments", "insert")[0].overlap_allowed).toBe(false);
  });

  it("asks when someone else took the time a moment ago", async () => {
    connect({
      appointments: [
        NONE,
        { data: null, error: { code: "23P01", message: "conflicting key value" } },
      ],
    });
    const result = await createAppointment(BOOKING);
    expect(result.warning?.problems).toEqual(["busy"]);
    expect(result.warning?.message).toMatch(/just booked/);
  });

  it("then books over them, though nothing was in the way when it looked", async () => {
    const { written } = connect({ appointments: [NONE, SAVED] });
    const result = await createAppointment({ ...BOOKING, accepted: ["busy"] });
    expect(result).toEqual({ appointmentId: IDS.appointment });
    expect(written("appointments", "insert")[0].overlap_allowed).toBe(true);
  });

  it("goes by the time a visit was given around it, not what its service gets now", async () => {
    const cleanUp = appointmentRow({
      buffer_after_min: 30,
      customer: customerRow({ name: "Bea Brown" }),
    });
    connect({ appointments: [rows([cleanUp]), SAVED] });
    expect((await createAppointment({ ...BOOKING, time: "11:00" })).warning?.message).toBe(
      "Stylist A already has Bea Brown, 10:00 – 10:45 AM."
    );

    const service = serviceRow({ buffer_after_min: 30 });
    connect({ appointments: [rows([appointmentRow({ service })]), SAVED] });
    expect((await createAppointment({ ...BOOKING, time: "11:00" })).warning).toBeUndefined();
  });

  it("gives the salon's own reasons for being closed or away", async () => {
    connect({
      appointments: NONE,
      business_closures: rows([
        { id: "x", starts_on: "2026-06-18", ends_on: "2026-06-18", reason: "Juneteenth" },
      ]),
    });
    expect((await createAppointment(BOOKING)).warning?.message).toBe(
      "The salon is closed on Thursday, June 18 (Juneteenth)."
    );

    connect({
      appointments: NONE,
      staff_breaks: rows([{ staff_id: IDS.staff, weekday: 4, starts_min: 600, ends_min: 630 }]),
      staff_time_off: rows([
        {
          id: "y",
          staff_id: IDS.staff,
          starts_at: "2026-06-18T17:30:00+00:00",
          ends_at: "2026-06-19T17:30:00+00:00",
          reason: null,
        },
      ]),
    });
    expect((await createAppointment(BOOKING)).warning).toEqual({
      problems: ["break", "time-off"],
      message: "Stylist A is on a break then. Stylist A is off then.",
    });
  });
});

describe("getFreeTimes", () => {
  const OTHER = "d2222222-2222-4222-8222-222222222222";
  const ask = { serviceId: IDS.service, staffId: IDS.staff, date: "2026-06-18" };
  /** Start times on the salon's clock, as "10:45". */
  const clock = (times: { startsAt: string }[]) =>
    times.map(({ startsAt }) =>
      new Date(Date.parse(startsAt) - 7 * 3_600_000).toISOString().slice(11, 16)
    );
  const both = {
    staff: rows([staffRow(), staffRow({ id: OTHER, name: "Stylist B" })]),
    staff_services: rows([
      { staff_id: IDS.staff, service_id: IDS.service },
      { staff_id: OTHER, service_id: IDS.service },
    ]),
  };

  it("leaves out what would run into another appointment", async () => {
    connect({ appointments: rows([appointmentRow()]) });
    const { times } = await getFreeTimes(ask);
    const found = clock(times!);
    expect(found).toEqual(expect.arrayContaining(["09:00", "09:15", "10:45", "17:15"]));
    for (const taken of ["09:30", "10:00", "10:30", "17:30"]) expect(found).not.toContain(taken);
  });

  it("counts the appointment being moved as free", async () => {
    const own = appointmentRow();
    connect({ appointments: [{ data: own, error: null }, rows([own])] });
    const { times } = await getFreeTimes({ ...ask, moving: IDS.appointment });
    expect(clock(times!)).toContain("10:00");
  });

  it("looks for room for an appointment as long as the one being moved", async () => {
    // An hour and a half until the salon closes, though its service now takes half that.
    const own = appointmentRow({ ends_at: "2026-06-18T18:30:00+00:00" });
    connect({ appointments: [{ data: own, error: null }, rows([own])] });
    const { times } = await getFreeTimes({ ...ask, moving: IDS.appointment });
    expect(clock(times!).at(-1)).toBe("16:30");
  });

  it("looks at everyone who does it when nobody was chosen", async () => {
    connect({ ...both, appointments: rows([appointmentRow()]) });
    const { times } = await getFreeTimes({ ...ask, staffId: null });
    const at = (time: string) => times![clock(times!).indexOf(time)].staffIds;
    expect(at("09:00")).toEqual([IDS.staff, OTHER]);
    expect(at("10:00")).toEqual([OTHER]);
  });

  it("doesn't offer somebody who has left, or doesn't do it", async () => {
    connect({
      staff: rows([staffRow(), staffRow({ id: OTHER, is_active: false })]),
      staff_services: rows([{ staff_id: OTHER, service_id: IDS.service }]),
      appointments: NONE,
    });
    expect(await getFreeTimes({ ...ask, staffId: null })).toEqual({ times: [], nextDay: null });
  });

  it("points to the next day with an opening when there is none", async () => {
    connect({
      appointments: NONE,
      business_closures: rows([
        { id: "x", starts_on: "2026-06-17", ends_on: "2026-06-20", reason: null },
      ]),
    });
    expect(await getFreeTimes(ask)).toEqual({ times: [], nextDay: "2026-06-21" });
  });

  it("doesn't offer times that have gone", async () => {
    connect({ appointments: NONE });
    const { times } = await getFreeTimes({ ...ask, date: "2026-06-16" });
    expect(clock(times!)[0]).toBe("13:00");
  });

  it("says so when it can't tell", async () => {
    connect({ appointments: { data: null, error: { message: "relation missing" } } });
    expect(await getFreeTimes(ask)).toEqual({
      error: "Couldn't look up free times. You can still type one in.",
    });
  });
});

describe("loadAppointment", () => {
  const FOUND: Answer = { data: appointmentRow(), error: null };

  it("reports a failure instead of an empty history", async () => {
    connect({
      appointments: FOUND,
      appointment_events: { data: null, error: { message: "policy" } },
    });
    const { events, error } = await loadAppointment(IDS.appointment);
    expect(events).toBeUndefined();
    expect(error).toMatch(/try again/i);
  });

  it("can't tell another salon's appointment from one that was deleted", async () => {
    connect({ appointments: { data: null, error: null }, appointment_events: NONE });
    expect(await loadAppointment(IDS.appointment)).toEqual({ error: "Appointment not found." });
  });
});

describe("booking somebody new", () => {
  const newCustomer = { name: "Nia New", email: "nia@example.com", phone: "555-010-0199" };
  const request = { ...BOOKING, customerId: "", newCustomer };

  it("adds them to the salon and books them in one go", async () => {
    const { written } = connect({
      customers: [NONE, { data: { id: IDS.customer }, error: null }],
      appointments: [NONE, SAVED],
    });
    expect(await createAppointment(request)).toEqual({ appointmentId: IDS.appointment });
    expect(written("customers", "insert")).toEqual([
      { business_id: IDS.business, ...newCustomer },
    ]);
    expect(written("appointments", "insert")[0].customer_id).toBe(IDS.customer);
  });

  it("takes somebody who gives only a name, and mistakes them for nobody else", async () => {
    const { calls, written } = connect({
      customers: { data: { id: IDS.customer }, error: null },
      appointments: [NONE, SAVED],
    });
    const walkIn = { name: "Bo", email: "", phone: "" };
    expect(await createAppointment({ ...request, newCustomer: walkIn })).toEqual({
      appointmentId: IDS.appointment,
    });
    expect(written("customers", "insert")).toEqual([
      { business_id: IDS.business, name: "Bo", email: null, phone: null },
    ]);
    // Everybody else without an address has the same one.
    expect(calls.some(({ table, method }) => table === "customers" && method === "ilike")).toBe(
      false
    );
  });

  it("doesn't add them until the time is settled", async () => {
    const { written } = connect({
      appointments: rows([appointmentRow({ customer: customerRow({ name: "Bea Brown" }) })]),
    });
    expect((await createAppointment(request)).warning).toBeTruthy();
    expect(written("customers", "insert")).toHaveLength(0);
  });

  it("points at the existing customer instead of making a second one", async () => {
    const { written } = connect({
      customers: rows([{ id: IDS.customer, name: "Nia Newman" }]),
      appointments: [NONE, SAVED],
    });
    const result = await createAppointment(request);
    expect(result.customer).toEqual({ id: IDS.customer, name: "Nia Newman" });
    expect(result.error).toMatch(/Nia Newman already/);
    expect(written("customers", "insert")).toHaveLength(0);
    expect(written("appointments", "insert")).toHaveLength(0);
  });

  it("hands them back when the booking itself fails, so a retry doesn't add them twice", async () => {
    connect({
      customers: [NONE, { data: { id: IDS.customer }, error: null }],
      appointments: [NONE, { data: null, error: { code: "08006", message: "lost" } }],
    });
    const result = await createAppointment(request);
    expect(result.error).toMatch(/try again/i);
    expect(result.customer).toEqual({ id: IDS.customer, name: "Nia New" });
  });

  it("needs either a customer or someone new", async () => {
    expect((await createAppointment({ ...BOOKING, customerId: "" })).error).toBe(
      "Check the form for errors."
    );
  });
});

// ── Moving ──────────────────────────────────────────────────────────────

describe("moveAppointment", () => {
  const current = appointmentRow();
  const move = {
    appointmentId: IDS.appointment,
    staffId: IDS.staff,
    date: "2026-06-19",
    time: "14:00",
    seen: { status: current.status, startsAt: current.starts_at, staffId: IDS.staff },
  };
  const OTHER = "d2222222-2222-4222-8222-222222222222";
  const team = (details = {}) =>
    rows([staffRow(), staffRow({ id: OTHER, name: "Stylist B", ...details })]);
  const FOUND: Answer = { data: current, error: null };

  it("moves it, keeping its length and guarding against a change in between", async () => {
    const { written, calls } = connect({ appointments: [FOUND, NONE, SAVED] });
    expect(await moveAppointment(move)).toEqual({ appointmentId: IDS.appointment });
    expect(written("appointments", "update")).toEqual([
      {
        staff_id: IDS.staff,
        starts_at: "2026-06-19T21:00:00.000Z",
        ends_at: "2026-06-19T21:45:00.000Z",
        overlap_allowed: false,
        staff_requested: null,
      },
    ]);
    const guards = calls
      .slice(calls.findIndex(({ method }) => method === "update"))
      .filter(({ method }) => method === "eq" || method === "in")
      .map(({ args }) => args);
    expect(guards).toContainEqual(["starts_at", current.starts_at]);
    expect(guards).toContainEqual(["staff_id", IDS.staff]);
    expect(guards).toContainEqual(["status", ["pending", "confirmed"]]);
  });

  it("doesn't get in its own way", async () => {
    const { written } = connect({ appointments: [FOUND, rows([current]), SAVED] });
    const result = await moveAppointment({ ...move, date: "2026-06-18", time: "10:15" });
    expect(result).toEqual({ appointmentId: IDS.appointment });
    expect(written("appointments", "update")).toHaveLength(1);
  });

  it("stops when somebody else changed it first, and shows how it stands now", async () => {
    for (const meanwhile of [
      { starts_at: "2026-06-20T17:00:00+00:00" },
      { staff_id: OTHER },
      { status: "cancelled" as const },
    ]) {
      const { written } = connect({
        staff: team(),
        appointments: { data: appointmentRow(meanwhile), error: null },
      });
      const result = await moveAppointment(move);
      expect(result).toMatchObject({ changed: true, error: expect.stringMatching(/has changed/) });
      expect(written("appointments", "update")).toHaveLength(0);
      expect(revalidate).toHaveBeenCalledWith("/calendar");
    }
  });

  it("leaves finished appointments where they were", async () => {
    connect({ appointments: { data: appointmentRow({ status: "completed" }), error: null } });
    const seen = { ...move.seen, status: "completed" as const };
    expect((await moveAppointment({ ...move, seen })).error).toMatch(/completed/i);
  });

  it("keeps to the time it was given around it, not what its service gets now", async () => {
    const own = appointmentRow({ buffer_before_min: 15 });
    const before = appointmentRow({
      id: "a2222222-2222-4222-8222-222222222222",
      starts_at: "2026-06-19T20:15:00+00:00",
      ends_at: "2026-06-19T21:00:00+00:00",
      customer: customerRow({ name: "Bea Brown" }),
    });
    connect({ appointments: [{ data: own, error: null }, rows([before]), SAVED] });
    expect((await moveAppointment(move)).warning?.problems).toEqual(["busy"]);
  });

  it("gives it to nobody who has left, though one of theirs can still change time", async () => {
    const { written } = connect({
      staff: team({ is_active: false }),
      appointments: [FOUND, NONE, SAVED],
    });
    expect((await moveAppointment({ ...move, staffId: OTHER })).error).toBe(
      "Stylist B no longer works here, so they can't be booked."
    );
    expect(written("appointments", "update")).toHaveLength(0);

    connect({ staff: rows([staffRow({ is_active: false })]), appointments: [FOUND, NONE, SAVED] });
    expect(await moveAppointment(move)).toEqual({ appointmentId: IDS.appointment });
  });

  it("no longer says they asked for whoever they have now", async () => {
    const asked: Answer = { data: appointmentRow({ staff_requested: true }), error: null };
    const { written } = connect({ staff: team(), appointments: [asked, NONE, SAVED] });
    await moveAppointment({ ...move, staffId: OTHER });
    expect(written("appointments", "update")[0]).toMatchObject({
      staff_id: OTHER,
      staff_requested: null,
    });

    const later = connect({ staff: team(), appointments: [asked, NONE, SAVED] });
    await moveAppointment(move);
    expect(later.written("appointments", "update")[0].staff_requested).toBe(true);
  });

  it("is content when it is already there, as after an answer that got lost", async () => {
    const there = appointmentRow({
      starts_at: "2026-06-19T21:00:00+00:00",
      ends_at: "2026-06-19T21:45:00+00:00",
    });
    const { written } = connect({ appointments: { data: there, error: null } });
    expect(await moveAppointment(move)).toEqual({ appointmentId: IDS.appointment });
    expect(written("appointments", "update")).toHaveLength(0);
  });

  it("does nothing when nothing would change", async () => {
    const { written } = connect({ appointments: [FOUND, NONE, SAVED] });
    const result = await moveAppointment({ ...move, date: "2026-06-18", time: "10:00" });
    expect(result).toEqual({ appointmentId: IDS.appointment });
    expect(written("appointments", "update")).toHaveLength(0);
  });

  it("can't tell another salon's appointment from one that was deleted", async () => {
    connect({ appointments: { data: null, error: null } });
    expect((await moveAppointment(move)).error).toBe("Appointment not found.");
  });
});

// ── Status updates ──────────────────────────────────────────────────────

describe("updateAppointmentStatus", () => {
  /** This morning, so it can have an outcome. */
  const today = (details: Partial<AppointmentJoinedRow> = {}): Answer => ({
    data: appointmentRow({
      starts_at: "2026-06-16T17:00:00+00:00",
      ends_at: "2026-06-16T17:45:00+00:00",
      ...details,
    }),
    error: null,
  });
  const change = (status: AppointmentStatus, seen: Partial<AppointmentJoinedRow> = {}) => {
    const row = today(seen).data as AppointmentJoinedRow;
    return {
      appointmentId: IDS.appointment,
      status,
      seen: { status: row.status, startsAt: row.starts_at, staffId: row.staff_id },
    };
  };
  const DONE = { appointmentId: IDS.appointment };

  it("only applies the transition to the appointment it was validated against", async () => {
    const { calls, written } = connect({ appointments: [today(), SAVED] });

    expect(await updateAppointmentStatus(change("completed"))).toEqual(DONE);

    expect(written("appointments", "update")).toEqual([{ status: "completed" }]);
    const updateFilters = calls
      .slice(calls.findIndex((c) => c.method === "update"))
      .filter((c) => c.method === "eq")
      .map((c) => c.args);
    expect(updateFilters).toContainEqual(["id", IDS.appointment]);
    expect(updateFilters).toContainEqual(["status", "confirmed"]);
    expect(updateFilters).toContainEqual(["starts_at", "2026-06-16T17:00:00+00:00"]);
    expect(updateFilters).toContainEqual(["staff_id", IDS.staff]);
  });

  it("does not report success when a concurrent change wins the race", async () => {
    // Validated as confirmed, but another request cancelled it before this
    // update ran: the guarded update touches nothing.
    connect({ appointments: [today(), { data: null, error: null }] });

    const result = await updateAppointmentStatus(change("completed"));

    expect(result).toMatchObject({ changed: true, error: expect.stringMatching(/has changed/) });
    // The page behind it is out of date, so the answer brings a new one.
    expect(revalidate).toHaveBeenCalledWith("/dashboard");
  });

  it("doesn't bring back a request that was withdrawn while it was being answered", async () => {
    // Confirming is also how a cancelled appointment is put back, so going by
    // the status alone would do just that.
    const { written } = connect({ appointments: [today({ status: "cancelled" }), SAVED] });
    const result = await updateAppointmentStatus(change("confirmed", { status: "pending" }));
    expect(result.changed).toBe(true);
    expect(written("appointments", "update")).toHaveLength(0);
  });

  it("doesn't call off a visit that has moved since it was looked at", async () => {
    for (const meanwhile of [
      { starts_at: "2026-06-18T17:00:00+00:00" },
      { staff_id: "d2222222-2222-4222-8222-222222222222" },
    ]) {
      const { written } = connect({ appointments: [today(meanwhile), SAVED] });
      const result = await updateAppointmentStatus(change("cancelled"));
      expect(result.changed).toBe(true);
      expect(written("appointments", "update")).toHaveLength(0);
    }
  });

  it("is content when it already is what was asked for", async () => {
    const { written } = connect({ appointments: today() });
    expect(await updateAppointmentStatus(change("confirmed", { status: "pending" }))).toEqual(DONE);
    expect(written("appointments", "update")).toHaveLength(0);
  });

  it("hides database errors behind an actionable message", async () => {
    connect({
      appointments: [
        today(),
        {
          data: null,
          error: { code: "XX000", message: 'relation "appointments" internal failure' },
        },
      ],
    });

    const result = await updateAppointmentStatus(change("completed"));

    expect(result.error).toMatch(/try again/i);
    expect(result.error).not.toMatch(/relation|appointments"/);
  });

  it("rejects a malformed appointment id before opening a connection", async () => {
    const result = await updateAppointmentStatus({
      ...change("completed"),
      appointmentId: "apt_1",
    });

    expect(result.error).toBe("Invalid status update.");
    expect(supabase).not.toHaveBeenCalled();
  });

  it("won't complete or miss an appointment that isn't until another day", async () => {
    const later = { starts_at: "2026-06-18T17:00:00+00:00" };
    for (const status of ["completed", "no-show"] as const) {
      const { written } = connect({ appointments: [today(later), SAVED] });
      expect((await updateAppointmentStatus(change(status, later))).error).toMatch(
        /Thursday, June 18/
      );
      expect(written("appointments", "update")).toHaveLength(0);
    }
  });

  describe("putting right one that was set by mistake", () => {
    const missed = { status: "no-show" as const };
    const since = rows([
      appointmentRow({
        id: "a2222222-2222-4222-8222-222222222222",
        starts_at: "2026-06-16T17:30:00+00:00",
        ends_at: "2026-06-16T18:15:00+00:00",
        customer: customerRow({ name: "Bea Brown" }),
      }),
    ]);

    it("puts it back", async () => {
      const { written } = connect({ appointments: [today(missed), NONE, SAVED] });
      expect(await updateAppointmentStatus(change("confirmed", missed))).toEqual(DONE);
      expect(written("appointments", "update")).toEqual([
        { status: "confirmed", overlap_allowed: false },
      ]);
    });

    it("says who has the time by now, and leaves it to the salon", async () => {
      const { written } = connect({ appointments: [today(missed), since] });
      const result = await updateAppointmentStatus(change("confirmed", missed));
      expect(result.warning).toEqual({
        problems: ["busy"],
        message: "Stylist A already has Bea Brown, 10:30 – 11:15 AM.",
      });
      expect(written("appointments", "update")).toHaveLength(0);

      const again = connect({ appointments: [today(missed), since, SAVED] });
      const accepted = ["busy" as const];
      expect(await updateAppointmentStatus({ ...change("confirmed", missed), accepted })).toEqual(
        DONE
      );
      expect(again.written("appointments", "update")).toEqual([
        { status: "confirmed", overlap_allowed: true },
      ]);
    });

    it("doesn't mind that it was outside working hours", async () => {
      const early = {
        ...missed,
        starts_at: "2026-06-16T13:00:00+00:00",
        ends_at: "2026-06-16T13:45:00+00:00",
      };
      connect({ appointments: [today(early), NONE, SAVED] });
      expect(await updateAppointmentStatus(change("confirmed", early))).toEqual(DONE);
    });

    it("asks when someone else took the time a moment ago", async () => {
      connect({
        appointments: [
          today(missed),
          NONE,
          { data: null, error: { code: "23P01", message: "appointment_overlap" } },
        ],
      });
      const result = await updateAppointmentStatus(change("confirmed", missed));
      expect(result.warning?.problems).toEqual(["busy"]);
      expect(result.warning?.message).toMatch(/just booked/);
    });
  });
});

describe("saveAppointmentNote", () => {
  it("saves it, and clears it when emptied", async () => {
    const { written } = connect({ appointments: [SAVED, SAVED] });
    expect(await saveAppointmentNote(IDS.appointment, "  Allergic to ammonia ")).toEqual({});
    expect(await saveAppointmentNote(IDS.appointment, " ")).toEqual({});
    expect(written("appointments", "update")).toEqual([
      { staff_note: "Allergic to ammonia" },
      { staff_note: null },
    ]);
  });

  it("does not claim to have saved to an appointment it can't see", async () => {
    connect({ appointments: { data: null, error: null } });
    expect((await saveAppointmentNote(IDS.appointment, "Hi")).error).toBe("Appointment not found.");
  });
});
