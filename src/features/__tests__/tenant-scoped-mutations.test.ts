import { beforeEach, describe, expect, it, vi } from "vitest";

import { recordingClient, type Answer } from "@/test/recording-client";
import { appointmentRow } from "@/test/rows";

/**
 * RLS removes rows the caller cannot see from an UPDATE or DELETE instead of
 * raising, so PostgREST answers `{ data: null, error: null }` — the exact
 * shape a successful mutation of nothing would take. These tests prove the
 * server actions read that shape as a miss rather than as success.
 *
 * That RLS genuinely produces zero rows for a cross-tenant target is proven
 * against real PostgreSQL in supabase/tests, not here.
 */

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));
vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));

const { redirect } = await import("next/navigation");
const { createClient } = await import("@/lib/db/server");
const staff = await import("@/features/staff/actions");
const services = await import("@/features/services/actions");
const settings = await import("@/features/settings/actions");
const customers = await import("@/features/customers/actions");
const { updateAppointmentStatus } = await import("@/features/appointments/actions");

const supabase = vi.mocked(createClient);

const ID = "3f1b9c40-0000-4000-8000-000000000001";
const STAFF = {
  name: "Avery Lee",
  role: "stylist",
  onlineBooking: true,
  serviceIds: [] as string[],
} as const;
const SERVICE = {
  name: "Haircut",
  category: "hair",
  durationMin: 45,
  price: 55,
  description: "",
  bufferBeforeMin: 0,
  bufferAfterMin: 0,
  onlineBooking: true,
  staffIds: [] as string[],
} as const;
const CUSTOMER = { name: "Avery Lee", email: "avery@example.com", phone: "555-0100" };
const BUSINESS = {
  name: "Glow Studio",
  email: "hello@glow.example.com",
  phone: "555-0100",
  address: "123 Main St",
  about: "",
};
const BOOKING_SETTINGS = {
  enabled: true,
  slug: "glow-studio",
  brandColor: "emerald",
  intervalMin: 15,
  minNoticeMin: 120,
  maxAdvanceDays: 60,
  changeNoticeMin: 1440,
  autoConfirm: true,
} as const;
const WEEK = { followsBusinessHours: true, hours: [], breaks: [] };
const APPOINTMENT = appointmentRow({ id: ID });
const CANCEL = {
  appointmentId: ID,
  status: "cancelled",
  seen: {
    status: APPOINTMENT.status,
    startsAt: APPOINTMENT.starts_at,
    staffId: APPOINTMENT.staff_id,
  },
} as const;

/** Every mutation returns "no row touched" — the RLS-filtered case. */
const filteredOut: Answer = { data: null, error: null };
const touched: Answer = { data: { id: ID }, error: null };
/** getBusinessId() reads the caller's own profile before settings writes. */
const ownProfile: Answer = { data: { business_id: ID }, error: null };
/** What the schedule functions raise for a row outside the caller's salon. */
const noSuchRow: Answer = { data: null, error: { code: "P0002", message: "staff_not_found" } };

function connect(answers: Record<string, Answer | Answer[]>) {
  const connection = recordingClient({ profiles: ownProfile, ...answers });
  supabase.mockResolvedValue(connection.client);
  return connection;
}

/** Each of the mutations aimed at a row by its id. */
const byId: [name: string, run: () => Promise<{ error?: string }>][] = [
  ["rename staff", () => staff.updateStaff(ID, { ...STAFF, serviceIds: [] })],
  ["deactivate staff", () => staff.setStaffActive(ID, false)],
  ["delete staff", () => staff.deleteStaff(ID)],
  ["change a service", () => services.updateService(ID, { ...SERVICE, staffIds: [] })],
  ["take a service off the menu", () => services.setServiceActive(ID, false)],
  ["delete a service", () => services.deleteService(ID)],
  ["change a customer", () => customers.updateCustomer(ID, CUSTOMER)],
];

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-06-16T20:00:00Z"), toFake: ["Date"] });
  supabase.mockReset();
  vi.mocked(redirect).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false");
});

describe("mutations filtered out by RLS", () => {
  it.each(byId)(
    "%s: a miss, without saying whether the row exists elsewhere",
    async (_, run) => {
      connect({ staff: filteredOut, services: filteredOut, customers: filteredOut });
      const { error } = await run();
      expect(error).toMatch(/no longer exists, or isn't yours to change/);
      expect(error).not.toMatch(/tenant|business|permission|denied/i);
    }
  );

  it("treats somebody else's schedule the same way", async () => {
    connect({ save_staff_schedule: noSuchRow });
    const { error } = await staff.saveStaffSchedule(ID, WEEK);
    expect(error).toMatch(/no longer exists, or isn't yours to change/);
  });

  it("doesn't claim to have removed time off or a closed day that isn't there", async () => {
    connect({ staff_time_off: filteredOut, business_closures: filteredOut });
    expect((await staff.removeTimeOff(ID)).error).toMatch(/already removed/);
    expect((await settings.removeClosure(ID)).error).toMatch(/already removed/);
  });

  it("reports a failed save for the salon itself, not a not-found", async () => {
    // The target is the caller's own business, never a client-chosen record,
    // so "not found" would misdescribe it.
    connect({ businesses: filteredOut });
    expect((await settings.updateBusinessProfile(BUSINESS)).error).toMatch(/couldn't save/i);
    expect((await settings.updateBookingSettings(BOOKING_SETTINGS)).error).toMatch(
      /couldn't save/i
    );
    expect((await settings.updateTimeZone("America/Chicago")).error).toMatch(/couldn't save/i);
    expect((await settings.updateReminder(120)).error).toMatch(/couldn't save/i);
  });
});

describe("mutations that do touch a row", () => {
  it("still report success", async () => {
    connect({ staff: touched, services: touched, customers: touched, businesses: touched });
    for (const [name, run] of byId) {
      // Their own page goes with them, so there is somewhere else to be.
      if (name === "delete staff") await expect(run()).rejects.toThrow("NEXT_REDIRECT");
      else expect(await run()).toEqual({});
    }
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/staff");
    expect(await settings.updateBusinessProfile(BUSINESS)).toEqual({});
    expect(await settings.updateBookingSettings(BOOKING_SETTINGS)).toEqual({});
    expect(await settings.updateTimeZone("America/Chicago")).toEqual({});
    expect(await settings.updateReminder(null)).toEqual({});
    expect(await staff.saveStaffSchedule(ID, WEEK)).toEqual({});
  });

  it("only ever writes to the caller's own business", async () => {
    const { calls, written } = connect({
      businesses: touched,
      staff: touched,
      services: touched,
    });
    const forged = { business_id: "someone-else", businessId: "someone-else", id: "someone-else" };
    await settings.updateBusinessProfile({ ...BUSINESS, ...forged });
    await staff.createStaff({ ...STAFF, serviceIds: [], ...forged });
    await services.createService({ ...SERVICE, staffIds: [], ...forged });
    await staff.addTimeOff(ID, {
      allDay: true,
      startsOn: "2026-06-18",
      endsOn: "2026-06-18",
      startsAt: "09:00",
      endsAt: "17:00",
      reason: "",
      ...forged,
    });
    await settings.addClosure({
      startsOn: "2026-06-18",
      endsOn: "2026-06-18",
      reason: "",
      ...forged,
    });

    expect(calls.find(({ table, method }) => table === "businesses" && method === "eq")?.args)
      .toEqual(["id", ID]);
    for (const table of ["staff", "services", "business_closures"]) {
      expect(written(table, "insert")[0]).toMatchObject({ business_id: ID });
    }
    expect(JSON.stringify(calls)).not.toContain("someone-else");
  });
});

describe("domain-specific failures", () => {
  const referenced: Answer = { data: null, error: { code: "23503", message: "fk" } };

  it("still explains a service blocked by its appointment history", async () => {
    connect({ services: referenced });
    expect((await services.deleteService(ID)).error).toMatch(/appointment history/);
  });

  it("offers a way to remove somebody without losing their appointments", async () => {
    connect({ staff: referenced });
    expect((await staff.deleteStaff(ID)).error).toMatch(/no longer working here/);
  });

  it("says a page address is taken without saying by whom", async () => {
    connect({
      businesses: {
        data: null,
        error: {
          code: "23505",
          message: 'duplicate key value violates unique constraint "businesses_slug_key"',
        },
      },
    });
    const { error } = await settings.updateBookingSettings(BOOKING_SETTINGS);
    expect(error).toMatch(/another salon uses that address/i);
    expect(error).not.toMatch(/constraint|key|businesses/);
  });

  it("asks for a time zone before customers can book", async () => {
    connect({
      businesses: {
        data: null,
        error: {
          code: "23514",
          message:
            'new row for relation "businesses" violates check constraint "businesses_enabled_needs_timezone_check"',
        },
      },
    });
    const { error } = await settings.updateBookingSettings(BOOKING_SETTINGS);
    expect(error).toMatch(/choose your time zone first/i);
    expect(error).not.toMatch(/constraint|businesses/);
  });

  it("only sends on a time zone that both this server and the database know", async () => {
    const { written } = connect({
      businesses: { data: null, error: { code: "22023", message: "unknown time zone" } },
    });
    expect((await settings.updateTimeZone("Mars/Olympus_Mons")).error).toMatch(/pick a time zone/i);
    expect(written("businesses", "update")).toEqual([]);
    expect((await settings.updateTimeZone("America/Chicago")).error).toMatch(/pick another/i);
    expect(written("businesses", "update")).toEqual([{ timezone: "America/Chicago" }]);
  });

  it("only sends on a reminder that leaves customers time to act on it", async () => {
    const { written } = connect({ businesses: touched });
    for (const wrong of [0, 5, 20_000, 90.5, Number.NaN]) {
      expect((await settings.updateReminder(wrong)).error).toMatch(/pick when/i);
    }
    expect(written("businesses", "update")).toEqual([]);
    await settings.updateReminder(120);
    await settings.updateReminder(null);
    expect(written("businesses", "update")).toEqual([
      { reminder_lead_min: 120 },
      { reminder_lead_min: null },
    ]);
  });

  it("keeps what the database said to itself", async () => {
    const broken: Answer = {
      data: null,
      error: { code: "XX000", message: 'policy "tenant update" on table "secrets"' },
    };
    connect({
      staff: broken,
      services: broken,
      customers: broken,
      businesses: broken,
      business_closures: broken,
      staff_time_off: broken,
      replace_business_hours: broken,
      save_staff_schedule: broken,
    });
    const attempts = [
      ...byId.map(([, run]) => run()),
      customers.createCustomer(CUSTOMER),
      staff.createStaff({ ...STAFF, serviceIds: [] }),
      staff.saveStaffSchedule(ID, WEEK),
      staff.removeTimeOff(ID),
      services.createService({ ...SERVICE, staffIds: [] }),
      settings.updateBusinessProfile(BUSINESS),
      settings.updateBookingSettings(BOOKING_SETTINGS),
      settings.updateTimeZone("America/Chicago"),
      settings.updateReminder(1440),
      settings.saveBusinessHours([]),
      settings.addClosure({ startsOn: "2026-06-18", endsOn: "2026-06-18", reason: "" }),
      settings.removeClosure(ID),
    ];
    for (const { error } of await Promise.all(attempts)) {
      expect(error).toMatch(/try again/i);
      expect(error).not.toMatch(/policy|table|secrets/);
    }
  });

  it("tells the salon when someone was added but their services weren't", async () => {
    connect({
      staff: touched,
      set_staff_services: { data: null, error: { code: "08006", message: "lost" } },
    });
    const { error } = await staff.createStaff({ ...STAFF, serviceIds: [ID] });
    expect(error).toMatch(/Avery Lee was added, but not the services/);
  });

  it("reports an unseen appointment as not found", async () => {
    // The status transition check reads the appointment first, under the same
    // policy as the update, so an invisible row never reaches the mutation.
    connect({ appointments: filteredOut });
    expect((await updateAppointmentStatus(CANCEL)).error).toBe("Appointment not found.");
  });

  it("reports a stale view when the appointment vanishes after the pre-read", async () => {
    // The race the pre-read cannot cover: the row is visible when its status
    // is checked, then gone — a concurrent cascade delete — by the time the
    // update runs. Zero affected rows must not read as success.
    connect({ appointments: [{ data: APPOINTMENT, error: null }, filteredOut] });
    expect((await updateAppointmentStatus(CANCEL)).error).toMatch(/has changed/);
  });
});
