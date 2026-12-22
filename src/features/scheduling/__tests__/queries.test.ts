import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { recordingClient, rows } from "@/test/recording-client";

vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));

const { createClient } = await import("@/lib/db/server");
const { getSalonSchedule } = await import("@/features/scheduling/queries");
const { getStaffServices } = await import("@/features/staff/queries");

const supabase = vi.mocked(createClient);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false");
});

afterEach(() => vi.unstubAllEnvs());

describe("getSalonSchedule", () => {
  it("asks for closed dates a day either side, since the salon may be a day ahead or behind", async () => {
    const { client, calls } = recordingClient({
      staff: rows([]),
      business_hours: rows([]),
      staff_hours: rows([]),
      staff_breaks: rows([]),
      staff_time_off: rows([]),
      business_closures: rows([]),
    });
    supabase.mockResolvedValue(client);
    await getSalonSchedule(
      Date.parse("2026-06-18T20:00:00Z"),
      Date.parse("2026-06-19T20:00:00Z")
    );
    const bounds = calls
      .filter(({ table, method }) => table === "business_closures" && /^[gl]te$/.test(method))
      .map(({ args }) => args);
    expect(bounds).toEqual([
      ["ends_on", "2026-06-17"],
      ["starts_on", "2026-06-20"],
    ]);
  });
});

describe("getStaffServices", () => {
  it("reads past the most rows the API returns at once", async () => {
    const page = (count: number, staff: string) =>
      Array.from({ length: count }, (_, i) => ({ staff_id: staff, service_id: `s${i}` }));
    supabase.mockResolvedValue(
      recordingClient({
        staff_services: [
          { data: page(1000, "a"), error: null, count: 1200 },
          { data: page(200, "b"), error: null, count: 1200 },
        ],
      }).client
    );
    const services = await getStaffServices();
    expect(services.a).toHaveLength(1000);
    expect(services.b).toHaveLength(200);
  });
});
