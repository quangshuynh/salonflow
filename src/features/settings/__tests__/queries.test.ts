import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { recordingClient, type Answer } from "@/test/recording-client";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));

const { createClient } = await import("@/lib/db/server");
const { getBusinessSettings } = await import("@/features/settings/queries");

const answer = (businesses: Answer) =>
  vi.mocked(createClient).mockResolvedValue(recordingClient({ businesses }).client as never);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
});
afterEach(() => vi.unstubAllEnvs());

it("sends somebody who has no salon yet to set one up", async () => {
  answer({ data: null, error: null });
  await expect(getBusinessSettings()).rejects.toMatchObject({
    digest: expect.stringMatching(/^NEXT_REDIRECT;.*;\/onboarding;/),
  });
});

it("doesn't take a failed read for not having a salon", async () => {
  // They would be asked to set up a second one.
  answer({ data: null, error: { message: "boom" } });
  await expect(getBusinessSettings()).rejects.toMatchObject({ message: "boom" });
});
