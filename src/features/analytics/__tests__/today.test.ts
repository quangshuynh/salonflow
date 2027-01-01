import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
}));

vi.mock("@/features/demo/store", async (original) => {
  const store = await original<typeof import("@/features/demo/store")>();
  return { ...store, getDemo: vi.fn(store.getDemo) };
});

const { getReport, getToday } = await import("@/features/analytics/queries");
const { getDemo } = await import("@/features/demo/store");

/** A Wednesday, 1 PM in the demo salon. */
const NOW = Date.parse("2026-06-17T20:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
  vi.stubEnv("SALONFLOW_DEMO_CLOCK", "");
});
afterEach(() => {
  vi.mocked(getDemo).mockReset();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("getToday", () => {
  it("adds up the same day it lists", async () => {
    const today = await getToday();
    expect(today.date).toBe("2026-06-17");
    const going = today.appointments.filter(({ status }) => status !== "cancelled");
    expect(today.summary.appointments).toBe(going.length);
    const drawn = today.team.flatMap(({ placed }) => placed).length;
    expect(drawn).toBe(going.length);
  });

  it("brings up what needs an answer, whichever day it is for", async () => {
    const { requests } = await getToday();
    expect(requests.length).toBeGreaterThan(0);
    for (const { status, startsAt } of requests) {
      expect(status).toBe("pending");
      expect(Date.parse(startsAt)).toBeGreaterThan(NOW);
    }
  });

  it("counts a week of new customers from the start of the salon's day", async () => {
    const { newCustomers } = await getToday();
    expect(newCustomers).toBeGreaterThan(0);
  });
});

describe("getReport", () => {
  it("compares with the stretch before, when the salon goes back that far", async () => {
    for (const days of [7, 28, 91] as const) {
      expect((await getReport(days)).previous?.completed).toBeGreaterThan(0);
    }
  });

  it("doesn't call a salon's first weeks growth", async () => {
    // Open for five weeks, so the four before the last four hold only one.
    const demo = await getDemo();
    const opened = new Date(NOW - 35 * 86_400_000).toISOString();
    vi.mocked(getDemo).mockResolvedValue({
      ...demo,
      appointments: demo.appointments.filter(({ startsAt }) => startsAt >= opened),
    });
    const { totals, previous } = await getReport(28);
    expect(totals.completed).toBeGreaterThan(0);
    expect(previous).toBeNull();
    expect((await getReport(7)).previous).not.toBeNull();
  });
});
