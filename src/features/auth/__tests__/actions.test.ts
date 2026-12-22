import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { recordingClient, type Answer } from "@/test/recording-client";

/** Ends an action the way Next.js does, and says where to. */
class Redirect extends Error {}
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Redirect(path);
  }),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ origin: "https://salonflow.example" }),
}));
vi.mock("@/lib/db/server", () => ({ createClient: vi.fn(), forgetSession: vi.fn() }));

const { createClient, forgetSession } = await import("@/lib/db/server");
const auth = await import("@/features/auth/actions");

const refused = (code: string, message = `${code}: internal words`) => ({
  data: { user: null, session: null },
  error: Object.assign(new Error(message), { code }),
});
const accepted = { data: { user: { id: "u1" }, session: {} }, error: null };
/** How somebody signed in, and how long ago, as their session tells it. */
const signedInBy = (method: string, secondsAgo = 0) => ({
  data: { claims: { amr: [{ method, timestamp: Date.now() / 1000 - secondsAgo }] } },
  error: null,
});

function connect(methods: Record<string, unknown>, answers: Record<string, Answer> = {}) {
  const { client, calls } = recordingClient(answers);
  const service = Object.fromEntries(
    Object.entries(methods).map(([name, answer]) => [name, vi.fn(async () => answer)])
  );
  vi.mocked(createClient).mockResolvedValue({ ...(client as object), auth: service } as never);
  return { service, calls };
}

/** Where an action sent somebody, or what it answered instead. */
async function outcome<Result>(action: Promise<Result>): Promise<Result | { to: string }> {
  try {
    return await action;
  } catch (error) {
    if (error instanceof Redirect) return { to: error.message };
    throw error;
  }
}

const login = { email: "rena@example.com", password: "a long enough one" };
const signup = { ...login, fullName: "Rena Cole", businessName: "Harbor & Vine" };
let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("signing in", () => {
  it("leads to the dashboard, which knows whether there is a salon yet", async () => {
    connect({ signInWithPassword: accepted });
    expect(await outcome(auth.signIn(login))).toEqual({ to: "/dashboard" });
  });

  it("leads back to the page somebody was sent away from, and only to pages of ours", async () => {
    connect({ signInWithPassword: accepted });
    expect(await outcome(auth.signIn(login, "/customers?q=lee"))).toEqual({ to: "/customers?q=lee" });
    expect(await outcome(auth.signIn(login, "https://evil.example/dashboard"))).toEqual({
      to: "/dashboard",
    });
  });

  it("explains a refusal in our own words, and leaves the log alone", async () => {
    connect({ signInWithPassword: refused("invalid_credentials") });
    const { error } = (await outcome(auth.signIn(login))) as { error: string };
    expect(error).toMatch(/don't match/);
    expect(error).not.toMatch(/internal/);
    expect(logged).not.toHaveBeenCalled();
  });

  it("doesn't pass on what it can't explain, but logs it", async () => {
    connect({ signInWithPassword: refused("unexpected_failure") });
    const { error } = (await outcome(auth.signIn(login))) as { error: string };
    expect(error).toMatch(/try again/i);
    expect(error).not.toMatch(/internal/);
    expect(logged).toHaveBeenCalledOnce();
  });
});

describe("signing up", () => {
  it("doesn't say who has an account when it is tried twice", async () => {
    // Only an address without one is refused, a minute after the first email.
    connect({ signUp: refused("over_email_send_rate_limit") });
    expect(await outcome(auth.signUp(signup))).toEqual({ confirmEmail: true });
    expect(logged).toHaveBeenCalledOnce();
  });

  it("sets the salon up on the clock of whoever is signing up", async () => {
    const { calls } = connect({ signUp: accepted });
    expect(await outcome(auth.signUp({ ...signup, timeZone: "America/Halifax" }))).toEqual({
      to: "/dashboard",
    });
    expect(calls).toEqual([
      {
        table: "create_business_with_owner",
        method: "rpc",
        args: [
          {
            business_name: "Harbor & Vine",
            owner_name: "Rena Cole",
            business_timezone: "America/Halifax",
          },
        ],
      },
    ]);
  });

  it("remembers the salon's name for when the email address is confirmed", async () => {
    const { service, calls } = connect({ signUp: { data: { user: {}, session: null }, error: null } });
    expect(await outcome(auth.signUp(signup))).toEqual({ confirmEmail: true });
    expect(service.signUp).toHaveBeenCalledWith({
      email: signup.email,
      password: signup.password,
      options: {
        data: { full_name: "Rena Cole", business_name: "Harbor & Vine" },
        emailRedirectTo: "https://salonflow.example/auth/confirm",
      },
    });
    expect(calls).toEqual([]);
  });

  it("carries on at the next step when only the salon couldn't be made", async () => {
    // Trying the whole form again would say that the address is taken.
    connect(
      { signUp: accepted },
      { create_business_with_owner: { data: null, error: { code: "08006", message: "gone" } } }
    );
    expect(await outcome(auth.signUp(signup))).toEqual({ to: "/onboarding" });
    expect(logged).toHaveBeenCalledOnce();
  });

  it("goes on to the dashboard if there already is a salon", async () => {
    connect(
      {},
      { create_business_with_owner: { data: null, error: { message: "Profile already exists" } } }
    );
    const { fullName, businessName } = signup;
    expect(await outcome(auth.completeOnboarding({ fullName, businessName }))).toEqual({
      to: "/dashboard",
    });
  });
});

describe("a forgotten password", () => {
  it("gets a link, without saying who has an account", async () => {
    const { service } = connect({ resetPasswordForEmail: { data: {}, error: null } });
    expect(await auth.requestPasswordReset({ email: login.email })).toEqual({});
    expect(service.resetPasswordForEmail).toHaveBeenCalledWith(login.email, {
      redirectTo: "https://salonflow.example/auth/confirm?for=password",
    });

    connect({ resetPasswordForEmail: refused("user_not_found") });
    expect(await auth.requestPasswordReset({ email: login.email })).toEqual({});
  });

  it("doesn't say who has one when it is asked for twice, either", async () => {
    // Only an address with an account gets this answer, a minute after the first.
    connect({ resetPasswordForEmail: refused("over_email_send_rate_limit") });
    expect(await auth.requestPasswordReset({ email: login.email })).toEqual({});
    // The same code means that no email goes out to anybody any more.
    expect(logged).toHaveBeenCalledOnce();
  });
});

describe("choosing a new password", () => {
  const password = "three quiet words";

  it("checks the link first, then changes it", async () => {
    const { service } = connect({ verifyOtp: accepted, updateUser: accepted });
    expect(await auth.setNewPassword({ password, token: "t0k3n" })).toEqual({ done: true });
    expect(service.verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: "t0k3n" });
    expect(service.updateUser).toHaveBeenCalledWith({ password });
  });

  it("never changes somebody else's because a link has expired", async () => {
    // Whoever is signed in on this computer isn't who the link was for.
    const { service } = connect({ verifyOtp: refused("otp_expired"), updateUser: accepted });
    expect(await auth.setNewPassword({ password, token: "0ld" })).toEqual({ expired: true });
    expect(service.updateUser).not.toHaveBeenCalled();
  });

  it("doesn't need the link again to try another password", async () => {
    const { service } = connect({
      verifyOtp: accepted,
      updateUser: refused("weak_password"),
      getClaims: signedInBy("otp"),
    });
    const first = await auth.setNewPassword({ password, token: "t0k3n" });
    expect(first).toEqual({ error: expect.stringMatching(/guess/), verified: true });

    service.updateUser.mockResolvedValue(accepted as never);
    expect(await auth.setNewPassword({ password })).toEqual({ done: true });
    expect(service.verifyOtp).toHaveBeenCalledOnce();
  });

  it("can follow a link that has just been opened here", async () => {
    for (const method of ["otp", "recovery", "magiclink"]) {
      connect({ updateUser: accepted, getClaims: signedInBy(method, 10 * 60) });
      expect(await auth.setNewPassword({ password }), method).toEqual({ done: true });
    }
  });

  it("takes more than a computer that was left signed in", async () => {
    for (const claims of [
      signedInBy("password"),
      // They did choose a new one here, but that was before lunch.
      signedInBy("recovery", 60 * 60),
      { data: null, error: null },
      { data: null, error: new Error("unreachable") },
    ]) {
      const { service } = connect({ updateUser: accepted, getClaims: claims });
      expect(await auth.setNewPassword({ password })).toEqual({ expired: true });
      expect(service.updateUser).not.toHaveBeenCalled();
    }
  });

  it("asks for a new link when the session has ended meanwhile", async () => {
    connect({ updateUser: refused("session_not_found"), getClaims: signedInBy("otp") });
    expect(await auth.setNewPassword({ password })).toEqual({ expired: true });
  });

  it("can't be a short one", async () => {
    const { service } = connect({ verifyOtp: accepted, updateUser: accepted });
    expect((await auth.setNewPassword({ password: "short", token: "t" })).error).toMatch(/8/);
    expect(service.verifyOtp).not.toHaveBeenCalled();
  });
});

describe("signing out", () => {
  it("leaves the salon's other devices signed in, because they share the account", async () => {
    const { service } = connect({ signOut: { error: null } });
    expect(await outcome(auth.signOut())).toEqual({ to: "/login" });
    expect(service.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(forgetSession).not.toHaveBeenCalled();
  });

  it("forgets this one even when the service can't be reached", async () => {
    // The next person at the desk mustn't find it still signed in.
    connect({ signOut: refused("unexpected_failure") });
    expect(await outcome(auth.signOut())).toEqual({ to: "/login" });
    expect(forgetSession).toHaveBeenCalledOnce();
  });
});
