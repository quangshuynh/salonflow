import { randomBytes } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { connect, findStack } from "../../scripts/lib/local-stack.mjs";
import { stranger } from "./salons";

/**
 * What we say about a refusal goes by the code the auth service gives it, so
 * these ask the real one.
 */

class Redirect extends Error {}
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Redirect(path);
  }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));

const { createClient } = await import("@/lib/db/server");
const auth = await import("@/features/auth/actions");

let operator: SupabaseClient;
/** This browser. The same one from action to action, as with a cookie. */
let here: SupabaseClient;
const made: string[] = [];
const newcomer = () => {
  const email = `${randomBytes(8).toString("hex")}@newcomer.example.com`;
  made.push(email);
  return { email, password: randomBytes(18).toString("base64url") };
};
const salon = { fullName: "Rosa Whitfield", businessName: "Tide & Timber" };

async function outcome<Result>(action: Promise<Result>): Promise<Result | { to: string }> {
  try {
    return await action;
  } catch (error) {
    if (error instanceof Redirect) return { to: error.message };
    throw error;
  }
}

beforeAll(() => {
  const { url, secretKey } = findStack()!;
  operator = connect({ url, key: secretKey });
});
beforeEach(() => {
  const { url, key } = inject("stack");
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", key);
  here = stranger();
  vi.mocked(createClient).mockResolvedValue(here as never);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(async () => {
  const { data } = await operator.auth.admin.listUsers({ perPage: 1000 });
  for (const { id, email } of data.users) {
    if (!made.includes(email ?? "")) continue;
    const { data: profile } = await operator
      .from("profiles")
      .select("business_id")
      .eq("id", id)
      .maybeSingle();
    if (profile) await operator.from("businesses").delete().eq("id", profile.business_id);
    await operator.auth.admin.deleteUser(id);
  }
});

describe("a refusal is explained", () => {
  it("when the email and password don't match, whether or not the account exists", async () => {
    const known = newcomer();
    await operator.auth.admin.createUser({ ...known, email_confirm: true });
    const answers = [
      await outcome(auth.signIn({ ...known, password: "not this one" })),
      await outcome(auth.signIn(newcomer())),
    ];
    expect(answers[0]).toEqual({ error: expect.stringMatching(/don't match/) });
    expect(answers[1]).toEqual(answers[0]);
  });

  it("when the address hasn't been confirmed", async () => {
    const account = newcomer();
    await operator.auth.admin.createUser({ ...account, email_confirm: false });
    expect(await outcome(auth.signIn(account))).toEqual({
      error: expect.stringMatching(/Confirm your email/),
    });
  });

  it("when there is an account already", async () => {
    const account = newcomer();
    await operator.auth.admin.createUser({ ...account, email_confirm: true });
    expect(await outcome(auth.signUp({ ...account, ...salon }))).toEqual({
      error: expect.stringMatching(/already an account/),
    });
  });

  it("when a new password is the old one, and when no link was opened", async () => {
    const account = newcomer();
    await operator.auth.admin.createUser({ ...account, email_confirm: true });
    const choose = (password: string) => auth.setNewPassword({ password });
    expect(await choose("somebody's new one")).toEqual({ expired: true });
    // Nor is being signed in enough, as anybody at the salon's computer is.
    expect(await outcome(auth.signIn(account))).toEqual({ to: "/dashboard" });
    expect(await choose("somebody's new one")).toEqual({ expired: true });

    const { data } = await operator.auth.admin.generateLink({
      type: "recovery",
      email: account.email,
    });
    const token = data.properties!.hashed_token;
    expect(await auth.setNewPassword({ password: account.password, token })).toEqual({
      error: expect.stringMatching(/have now/),
      verified: true,
    });
  });
});

describe("a new salon", () => {
  const zoneOfMine = async () =>
    (await here.from("businesses").select("name, timezone").single()).data;

  it("starts in the time zone it was made in", async () => {
    const answer = auth.signUp({ ...newcomer(), ...salon, timeZone: "America/Halifax" });
    expect(await outcome(answer)).toEqual({ to: "/dashboard" });
    expect(await zoneOfMine()).toEqual({ name: "Tide & Timber", timezone: "America/Halifax" });
    // Pressed twice, or in two tabs: there is still just the one.
    expect(await outcome(auth.completeOnboarding(salon))).toEqual({ to: "/dashboard" });
  });

  it("isn't turned away over a zone nobody has heard of", async () => {
    const answer = auth.signUp({ ...newcomer(), ...salon, timeZone: "Mars/Olympus_Mons" });
    expect(await outcome(answer)).toEqual({ to: "/dashboard" });
    expect(await zoneOfMine()).toEqual({ name: "Tide & Timber", timezone: "UTC" });
  });
});
