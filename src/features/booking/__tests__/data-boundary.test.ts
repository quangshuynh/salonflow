import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  BookingRow,
  BookingScheduleRow,
  SalonPageRow,
} from "@/features/booking/mappers";

/**
 * How the booking pages interpret what the database's public functions say.
 * That those functions answer correctly is proven against PostgreSQL in
 * supabase/tests/40_public_booking_test.sql.
 */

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

const { addDays, todayIn } = await import("@/lib/time");
const { createClient } = await import("@/lib/db/server");
const { getAvailability, getBooking, getSalonPage } = await import(
  "@/features/booking/queries"
);
const { cancelBooking, createBooking, rescheduleBooking } = await import(
  "@/features/booking/actions"
);

const NOW = Date.parse("2026-06-16T20:00:00Z");
const SERVICE = "e1111111-1111-4111-8111-111111111111";
const STAFF = "d1111111-1111-4111-8111-111111111111";
const OTHER_STAFF = "d2222222-2222-4222-8222-222222222222";
const TOKEN = "live_token_0123456789012345678901234567890123";

const IDENTITY = {
  slug: "north-star",
  name: "North Star",
  brand_color: "rose",
  email: "hi@northstar.example.com",
  phone: "555-0100",
  address: null,
  timezone: "America/New_York",
  accepting_bookings: true,
  change_notice_min: 1440,
  max_advance_days: 60,
};

const PAGE: SalonPageRow = {
  ...IDENTITY,
  about: null,
  auto_confirm: true,
  hours: [{ weekday: 1, starts_min: 540, ends_min: 1020 }],
  closures: [],
  services: [
    { id: SERVICE, name: "Cut", category: "hair", description: null, duration_min: 60, price_cents: 4550 },
  ],
  staff: [{ id: STAFF, name: "Ana", role: "stylist", service_ids: [SERVICE] }],
};

const BOOKING: BookingRow = {
  status: "confirmed",
  starts_at: "2026-06-22T14:00:00+00:00",
  ends_at: "2026-06-22T15:00:00+00:00",
  price_cents: 4550,
  contact_name: "Grace",
  staff_requested: false,
  change_deadline: "2026-06-21T14:00:00+00:00",
  can_change: true,
  cancellation: null,
  service: { id: SERVICE, name: "Cut" },
  staff: { id: STAFF, name: "Ana" },
  salon: IDENTITY,
};

const weekdays = [0, 1, 2, 3, 4, 5, 6];
const SCHEDULE: Omit<BookingScheduleRow, "noons"> = {
  timezone: "America/New_York",
  interval_min: 30,
  min_notice_min: 0,
  max_advance_days: 60,
  service: { duration_min: 60, buffer_before_min: 0, buffer_after_min: 0 },
  closures: [],
  staff: [
    {
      id: STAFF,
      hours: weekdays.map((weekday) => ({ weekday, starts_min: 540, ends_min: 660 })),
      breaks: [],
      busy: [],
    },
    {
      id: OTHER_STAFF,
      hours: weekdays.map((weekday) => ({ weekday, starts_min: 900, ends_min: 960 })),
      breaks: [],
      busy: [],
    },
  ],
};

const REQUEST = {
  token: TOKEN,
  slug: "north-star",
  serviceId: SERVICE,
  staffId: null,
  startsAt: "2026-06-22T14:00:00.000Z",
  price: 45.5,
  contact: { name: " Grace ", email: "grace@example.com", phone: "555-0100", note: "" },
};

type Answer = { data: unknown; error: unknown };

/**
 * Answers for the days it was asked about, as the database does: noon on each
 * of them that can be booked, in New York in summer.
 */
function schedule(
  overrides: Partial<BookingScheduleRow> = {},
  noonOn = (date: string) => `${date}T16:00:00+00:00`
) {
  return ({ p_from, p_days }: Record<string, unknown>): Answer => {
    const { max_advance_days } = { ...SCHEDULE, ...overrides };
    const today = todayIn("America/New_York", NOW);
    const noons = Array.from({ length: p_days as number }, (_, day) => addDays(p_from as string, day))
      .filter((date) => date >= today && date <= addDays(today, max_advance_days))
      .map(noonOn);
    return { data: { ...SCHEDULE, noons, ...overrides }, error: null };
  };
}

function answering(perFunction: Record<string, Answer | ((args: Record<string, unknown>) => Answer)>) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  vi.mocked(createClient).mockResolvedValue({
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      const answer = perFunction[name];
      return typeof answer === "function" ? answer(args) : answer;
    },
    from: () => {
      throw new Error("the public pages must never read a table");
    },
  } as unknown as Awaited<ReturnType<typeof createClient>>);
  return calls;
}

beforeEach(() => {
  jar.clear();
  vi.mocked(createClient).mockReset();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false");
  vi.stubEnv("SALONFLOW_DEMO_CLOCK", "");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("reading a salon's page", () => {
  it("shows the price to the cent", async () => {
    answering({ get_booking_page: { data: PAGE, error: null } });
    const page = await getSalonPage("North-Star");
    expect(page).toMatchObject({ name: "North Star", brandColor: "rose", timeZone: "America/New_York" });
    expect(page?.services[0].price).toBe(45.5);
  });

  it("reports an unknown salon as missing, and a failure as a failure", async () => {
    answering({ get_booking_page: { data: null, error: null } });
    expect(await getSalonPage("nowhere")).toBeNull();

    answering({ get_booking_page: { data: null, error: { code: "57P01", message: "down" } } });
    await expect(getSalonPage("north-star")).rejects.toMatchObject({ code: "57P01" });
  });
});

describe("finding times", () => {
  const ask = (overrides = {}) =>
    getAvailability({
      slug: "north-star",
      serviceId: SERVICE,
      staffId: null,
      from: "2026-06-22",
      days: 7,
      ...overrides,
    });

  it("offers everyone's times together, or one person's alone", async () => {
    answering({ get_booking_schedule: schedule() });
    const anyone = await ask();
    const one = await ask({ staffId: OTHER_STAFF });

    // 9, 9:30 and 10 with one, 3 PM with the other, in New York.
    expect(anyone?.days[0].times).toEqual([
      "2026-06-22T13:00:00.000Z",
      "2026-06-22T13:30:00.000Z",
      "2026-06-22T14:00:00.000Z",
      "2026-06-22T19:00:00.000Z",
    ]);
    expect(one?.days[0].times).toEqual(["2026-06-22T19:00:00.000Z"]);
    expect(anyone?.nextOpening).toBeNull();
  });

  it("looks further ahead when the days it was asked about are taken", async () => {
    const closures = [{ starts_on: "2026-06-01", ends_on: "2026-07-09", reason: "Renovating" }];
    const calls = answering({ get_booking_schedule: schedule({ closures }) });
    const found = await ask();

    expect(found?.days.every(({ status, reason }) => status === "closed" && reason === "Renovating")).toBe(true);
    expect(found?.nextOpening).toBe("2026-07-10");
    expect(calls).toHaveLength(2);
  });

  it("gives up at the last date the salon takes bookings for", async () => {
    const calls = answering({
      get_booking_schedule: schedule({ staff: [], max_advance_days: 365 }),
    });
    expect((await ask())?.nextOpening).toBeNull();
    expect(calls.length).toBeLessThanOrEqual(7);
  });

  it("doesn't search through the past, however old a date it is asked about", async () => {
    const calls = answering({ get_booking_schedule: schedule({ staff: [] }) });
    const found = await ask({ from: "2000-01-03" });
    expect(found?.days[0].status).toBe("out-of-range");
    expect(calls.length).toBeLessThanOrEqual(3);
  });

  it("offers nothing on a day it would get wrong, and says so in the log", async () => {
    // The database has heard that the clocks don't change this year after
    // all; the server this runs on hasn't. 9 o'clock would be booked as 10.
    answering({
      get_booking_schedule: schedule({}, (date) =>
        date === "2026-06-23" ? `${date}T17:00:00+00:00` : `${date}T16:00:00+00:00`
      ),
    });
    const found = await ask({ days: 3 });

    expect(found?.days.map(({ date, status, times }) => [date, status, times.length])).toEqual([
      ["2026-06-22", "open", 4],
      ["2026-06-23", "out-of-range", 0],
      ["2026-06-24", "open", 4],
    ]);
    const log = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(log).toContain("America/New_York");
    expect(log).toContain("2026-06-23");
  });

  it("looks past such days for the next opening too", async () => {
    answering({
      get_booking_schedule: schedule({}, (date) =>
        date < "2026-07-02" ? `${date}T17:00:00+00:00` : `${date}T16:00:00+00:00`
      ),
    });
    expect((await ask())?.nextOpening).toBe("2026-07-02");
  });

  it("offers nothing the database has not vouched for", async () => {
    // It is a day behind: midnight has only just passed here.
    answering({ get_booking_schedule: schedule({ noons: ["2026-06-22T16:00:00+00:00"] }) });
    const found = await ask({ days: 2 });
    expect(found?.days.map(({ status }) => status)).toEqual(["open", "out-of-range"]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("counts a booking's own time as free only for whoever holds its link", async () => {
    const calls = answering({ get_booking_schedule: schedule() });
    await ask();
    await ask({ token: TOKEN });
    expect(calls.map(({ args }) => args.p_token)).toEqual([undefined, TOKEN]);
  });

  it("does not ask the database about ids that can't exist", async () => {
    const calls = answering({});
    expect(await ask({ serviceId: "srv-1" })).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

describe("booking", () => {
  it("sends what the customer agreed to, tidied up, and never a tenant", async () => {
    const calls = answering({ create_booking: { data: BOOKING, error: null } });
    expect(await createBooking(REQUEST)).toEqual({ ok: true });
    expect(calls[0].args).toEqual({
      p_slug: "north-star",
      p_service_id: SERVICE,
      p_staff_id: null,
      p_starts_at: "2026-06-22T14:00:00.000Z",
      p_name: "Grace",
      p_email: "grace@example.com",
      p_phone: "555-0100",
      p_note: "",
      p_price_cents: 4550,
      p_token: TOKEN,
    });
  });

  it("tells an earlier booking from the one it was just asked for", async () => {
    // The first try got through, but its answer didn't get back. This is the
    // second, with another choice.
    const answered = (difference: Partial<BookingRow>) =>
      answering({ create_booking: { data: { ...BOOKING, ...difference }, error: null } });

    answered({ starts_at: "2026-06-22T15:00:00+00:00" });
    expect(await createBooking(REQUEST)).toEqual({ ok: true, earlier: true });
    answered({ service: { id: "e2222222-2222-4222-8222-222222222222", name: "Color" } });
    expect(await createBooking(REQUEST)).toEqual({ ok: true, earlier: true });

    answered({});
    expect(await createBooking({ ...REQUEST, staffId: OTHER_STAFF })).toEqual({
      ok: true,
      earlier: true,
    });
    expect(await createBooking({ ...REQUEST, staffId: STAFF })).toEqual({ ok: true });
  });

  it("explains each refusal in words", async () => {
    answering({
      create_booking: { data: null, error: { code: "P0001", message: "slot_unavailable" } },
    });
    const result = await createBooking(REQUEST);
    expect(result).toMatchObject({ ok: false, reason: "slot_unavailable" });
    expect("message" in result && result.message).toMatch(/just took that time/i);
  });

  it("keeps database detail to itself when something unexpected happens", async () => {
    answering({
      create_booking: {
        data: null,
        error: { code: "XX000", message: 'relation "appointments" exploded', details: "grace@example.com" },
      },
    });
    const result = await createBooking(REQUEST);
    expect(result).toMatchObject({ ok: false, reason: "failed" });
    expect(JSON.stringify(result)).not.toMatch(/relation|appointments|XX000/);
    // Nor may the log repeat who was booking.
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/grace/i);
  });

  it("survives not reaching the database at all", async () => {
    vi.mocked(createClient).mockResolvedValue({
      rpc: async () => {
        throw new TypeError("fetch failed");
      },
    } as unknown as Awaited<ReturnType<typeof createClient>>);
    expect(await createBooking(REQUEST)).toMatchObject({ ok: false, reason: "failed" });
  });

  it("checks the request itself before asking anyone", async () => {
    const calls = answering({});
    const bad = { ...REQUEST, contact: { ...REQUEST.contact, email: "grace" } };
    expect(await createBooking(bad)).toMatchObject({ ok: false, reason: "invalid_contact" });
    expect(await createBooking({ ...REQUEST, token: "short" })).toMatchObject({ ok: false });
    expect(await createBooking(null as unknown as typeof REQUEST)).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
  });
});

describe("holding a link", () => {
  it("opens, moves and cancels exactly the booking it belongs to", async () => {
    const calls = answering({
      get_booking: { data: BOOKING, error: null },
      reschedule_booking: { data: BOOKING, error: null },
      cancel_booking: { data: { ...BOOKING, status: "cancelled" }, error: null },
    });
    expect(await getBooking(TOKEN)).toMatchObject({ contactName: "Grace", price: 45.5, canChange: true });
    expect(
      await rescheduleBooking({ token: TOKEN, startsAt: REQUEST.startsAt, staffId: STAFF })
    ).toEqual({ ok: true });
    expect(await cancelBooking(TOKEN)).toEqual({ ok: true });
    expect(calls.map(({ args }) => args.p_token)).toEqual([TOKEN, TOKEN, TOKEN]);
  });

  it("does not look up something that can't be a link", async () => {
    const calls = answering({});
    expect(await getBooking("../../etc")).toBeNull();
    expect(await cancelBooking("nope")).toMatchObject({ ok: false, reason: "booking_not_found" });
    expect(calls).toHaveLength(0);
  });

  it("says why it is too late", async () => {
    answering({ cancel_booking: { data: null, error: { code: "P0001", message: "too_late" } } });
    expect(await cancelBooking(TOKEN)).toMatchObject({ ok: false, reason: "too_late" });
  });

  it("says when it has been moved often enough for one day", async () => {
    answering({
      reschedule_booking: { data: null, error: { code: "P0001", message: "too_many_changes" } },
    });
    const result = await rescheduleBooking({
      token: TOKEN,
      startsAt: REQUEST.startsAt,
      staffId: null,
    });
    expect(result).toMatchObject({ ok: false, reason: "too_many_changes" });
    expect("message" in result && result.message).toMatch(/several times today/i);
  });
});

describe("demo mode", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true"));

  it("books, shows and cancels without ever constructing a client", async () => {
    const page = (await getSalonPage("glow-and-co"))!;
    const service = page.services.find(({ name }) => name === "Women's Haircut")!;
    const times = await getAvailability({
      slug: page.slug,
      serviceId: service.id,
      staffId: null,
      from: "2026-06-20",
      days: 14,
    });
    const startsAt = times!.days.findLast(({ status }) => status === "open")!.times[0];

    expect(await getBooking(TOKEN)).toBeNull();
    expect(
      await createBooking({
        ...REQUEST,
        slug: page.slug,
        serviceId: service.id,
        price: service.price,
        startsAt,
      })
    ).toEqual({ ok: true });
    expect(await getBooking(TOKEN)).toMatchObject({ status: "pending", startsAt, contactName: "Grace" });

    // Sent again, and sent again with another choice.
    const again = { ...REQUEST, slug: page.slug, serviceId: service.id, price: service.price };
    expect(await createBooking({ ...again, startsAt })).toEqual({ ok: true });
    expect(await createBooking({ ...again, startsAt: "2026-06-20T17:00:00.000Z" })).toEqual({
      ok: true,
      earlier: true,
    });

    expect(await cancelBooking(TOKEN)).toEqual({ ok: true });
    expect(await getBooking(TOKEN)).toMatchObject({
      status: "cancelled",
      cancellation: "customer",
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("knows only its own salon", async () => {
    expect(await getSalonPage("north-star")).toBeNull();
  });
});
