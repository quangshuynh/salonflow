import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkSupabaseEnv, getSupabaseEnv } from "@/lib/db/env";

const URL = "https://example.supabase.co";

/** What the deployment is told. Whatever isn't said here isn't set. */
function setUp(env: { demo?: string; url?: string; key?: string; anonKey?: string }) {
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", env.demo);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", env.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", env.key);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", env.anonKey);
}

beforeEach(() => setUp({}));
afterEach(() => vi.unstubAllEnvs());

describe("which project to use", () => {
  it("takes either kind of key", () => {
    setUp({ url: URL, key: "sb_publishable_1", anonKey: "ey.legacy" });
    expect(getSupabaseEnv()).toEqual({ url: URL, key: "sb_publishable_1" });
    // A hosting panel leaves the variable there, with nothing in it.
    setUp({ url: URL, key: "", anonKey: "ey.legacy" });
    expect(getSupabaseEnv()).toEqual({ url: URL, key: "ey.legacy" });
  });

  it("uses none in the demo, whatever else is set", () => {
    setUp({ demo: "true", url: URL, key: "sb_publishable_1" });
    expect(getSupabaseEnv()).toBeNull();
    expect(checkSupabaseEnv).not.toThrow();
  });
});

describe("a project that is only half set up", () => {
  it("is refused, rather than shown to customers as the demo", () => {
    setUp({ url: URL });
    expect(checkSupabaseEnv).toThrow(/NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
    setUp({ key: "sb_publishable_1" });
    expect(checkSupabaseEnv).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it("isn't one that has been set up, or not at all", () => {
    setUp({ url: URL, anonKey: "ey.legacy" });
    expect(checkSupabaseEnv).not.toThrow();
    setUp({ url: "", key: "" });
    expect(checkSupabaseEnv).not.toThrow();
  });
});
