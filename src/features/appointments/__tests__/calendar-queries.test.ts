import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { recordingClient, rows } from "@/test/recording-client";
import { appointmentRow, businessRow, IDS, serviceRow, staffRow } from "@/test/rows";

vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
}));

const { createClient } = await import("@/lib/db/server");
const { getAppointment, getCalendar } = await import("@/features/appointments/queries");

/** A Tuesday, 1 PM in Los Angeles. */
const NOW = Date.parse("2026-06-16T20:00:00Z");
const TODAY = "2026-06-16";

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("SALONFLOW_DEMO_CLOCK", "");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.mocked(createClient).mockReset();
});

describe("the demo's calendar", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true"));

  it("opens on today", async () => {
    const calendar = await getCalendar({ date: null, view: "day", staffId: null });
    expect(calendar.date).toBe(TODAY);
    expect(calendar.days.map(({ date }) => date)).toEqual([TODAY]);
    expect(calendar.days[0].columns.length).toBeGreaterThan(2);
  });

  it("covers the week around a date, each day with its own appointments", async () => {
    const { days } = await getCalendar({ date: "2026-06-18", view: "week", staffId: null });
    expect(days.map(({ date }) => date)).toEqual([
      "2026-06-15",
      "2026-06-16",
      "2026-06-17",
      "2026-06-18",
      "2026-06-19",
      "2026-06-20",
      "2026-06-21",
    ]);
    const [tuesday] = (await getCalendar({ date: TODAY, view: "day", staffId: null })).days;
    expect(days[1]).toEqual(tuesday);
  });

  it("shows one person's column when asked for them", async () => {
    const { days } = await getCalendar({ date: TODAY, view: "day", staffId: "stf-1" });
    expect(days[0].columns.map(({ member }) => member.id)).toEqual(["stf-1"]);
  });

  it("opens on the day of the appointment a link names", async () => {
    const week = await getCalendar({ date: "2026-06-24", view: "day", staffId: null });
    const { appointment } = week.days[0].columns.flatMap(({ placed }) => placed)[0];
    const linked = await getCalendar({
      date: null,
      view: "day",
      staffId: null,
      appointmentId: appointment.id,
    });
    expect(linked.date).toBe("2026-06-24");
  });

  it("falls back to today when the link leads nowhere", async () => {
    const calendar = await getCalendar({
      date: null,
      view: "day",
      staffId: null,
      appointmentId: "gone",
    });
    expect(calendar.date).toBe(TODAY);
  });
});

describe("a real salon's calendar", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-key");
  });

  function answerWith(answers: Parameters<typeof recordingClient>[0]) {
    const recorded = recordingClient({
      businesses: { data: businessRow(), error: null },
      services: rows([serviceRow()]),
      staff: rows([staffRow()]),
      business_hours: rows([{ weekday: 2, starts_min: 540, ends_min: 1080 }]),
      staff_hours: rows([]),
      staff_breaks: rows([]),
      staff_time_off: rows([]),
      business_closures: rows([]),
      ...answers,
    });
    vi.mocked(createClient).mockResolvedValue(recorded.client);
    return recorded;
  }

  it("puts each appointment in its own person's column", async () => {
    answerWith({
      appointments: rows([
        appointmentRow({ starts_at: "2026-06-16T17:00:00Z", ends_at: "2026-06-16T18:00:00Z" }),
      ]),
    });
    const { days } = await getCalendar({ date: TODAY, view: "day", staffId: null });
    expect(days[0].columns).toMatchObject([
      { member: { id: IDS.staff }, bookedMin: 60, placed: [{ startsMin: 600, endsMin: 660 }] },
    ]);
  });

  it("still shows a visit from last night that runs on past midnight", async () => {
    // From 11:30 PM on Monday.
    const late = { starts_at: "2026-06-16T06:30:00Z", ends_at: "2026-06-16T07:30:00Z" };
    const { calls } = answerWith({ appointments: rows([appointmentRow(late)]) });
    const { days } = await getCalendar({ date: TODAY, view: "day", staffId: null });
    expect(days[0].columns[0].placed).toMatchObject([{ startsMin: 0, endsMin: 30 }]);
    const [, from] = calls.find(
      ({ table, method }) => table === "appointments" && method === "gte"
    )!.args as [string, string];
    expect(Date.parse(from)).toBeLessThanOrEqual(Date.parse(late.starts_at));
  });

  it("surfaces a failed read instead of showing an empty day", async () => {
    answerWith({ appointments: { data: null, error: { code: "XX000", message: "down" } } });
    await expect(getCalendar({ date: TODAY, view: "day", staffId: null })).rejects.toMatchObject({
      code: "XX000",
    });
  });

  it("knows a malformed id can't be an appointment", async () => {
    const { calls } = answerWith({});
    expect(await getAppointment("not-an-id")).toBeNull();
    expect(calls).toEqual([]);
  });
});
