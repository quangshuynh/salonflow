import { beforeEach, describe, expect, it, vi } from "vitest";

import { recordingClient, type Answer } from "@/test/recording-client";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));

const { createClient } = await import("@/lib/db/server");
const staff = await import("@/features/staff/actions");

const ID = "3f1b9c40-0000-4000-8000-000000000001";
const raised = (message: string): Answer => ({ data: null, error: { code: "P0001", message } });

function connect(answers: Record<string, Answer>) {
  const connection = recordingClient({
    profiles: { data: { business_id: ID }, error: null },
    ...answers,
  });
  vi.mocked(createClient).mockResolvedValue(connection.client);
  return connection;
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("a team that is as big as its plan allows", () => {
  it("is named as the reason somebody can't be added or brought back", async () => {
    connect({ staff: raised("staff_limit_reached") });
    const attempts = [
      await staff.createStaff({ name: "Dee", role: "stylist", onlineBooking: true, serviceIds: [] }),
      await staff.setStaffActive(ID, true),
    ];
    for (const { error } of attempts) expect(error).toMatch(/plan/);
  });
});
