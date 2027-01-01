import { beforeEach, describe, expect, it, vi } from "vitest";

import { recordingClient, type Answer } from "@/test/recording-client";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));

const { createClient } = await import("@/lib/db/server");
const { closeAccount, keepAccount } = await import("@/features/account/actions");
const settings = await import("@/features/settings/actions");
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

describe("closing a salon", () => {
  it("passes on the name that was typed and nothing about whose salon it is", async () => {
    const { calls } = connect({ close_account: { data: "2027-01-21T12:00:00Z", error: null } });
    expect(await closeAccount("Glow Studio")).toEqual({});
    expect(calls).toEqual([
      { table: "close_account", method: "rpc", args: [{ p_name: "Glow Studio" }] },
    ]);
  });

  it("says so when the name isn't the salon's", async () => {
    connect({ close_account: raised("wrong_name") });
    expect((await closeAccount("Glow")).error).toMatch(/isn't your salon's name/);
  });

  it("explains any other failure without repeating the database", async () => {
    connect({ close_account: raised("internal: secrets"), keep_account: raised("secrets") });
    for (const { error } of [await closeAccount("Glow"), await keepAccount()]) {
      expect(error).toMatch(/try again/i);
      expect(error).not.toMatch(/secrets/);
    }
  });

  it("does nothing in the demo, and says that", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    const { calls } = connect({});
    expect((await closeAccount("Glow & Co. Beauty Studio")).error).toMatch(/demo/i);
    expect((await keepAccount()).error).toMatch(/demo/i);
    expect(calls).toEqual([]);
  });

  it("explains why online booking can't be turned back on meanwhile", async () => {
    connect({ businesses: raised("account_closing") });
    const { error } = await settings.updateBookingSettings({
      enabled: true,
      slug: "glow-studio",
      brandColor: "emerald",
      intervalMin: 15,
      minNoticeMin: 120,
      maxAdvanceDays: 60,
      changeNoticeMin: 1440,
      autoConfirm: true,
    });
    expect(error).toMatch(/closing/);
  });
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
