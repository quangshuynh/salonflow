import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
}));

const { getToday } = await import("@/features/analytics/queries");

/** A Wednesday, 1 PM in the demo salon. */
const NOW = Date.parse("2026-06-17T20:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
  vi.stubEnv("SALONFLOW_DEMO_CLOCK", "");
});
afterEach(() => {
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
