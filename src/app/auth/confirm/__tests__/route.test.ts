import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** Ends a request the way Next.js does, and says where to. */
class Redirect extends Error {}
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Redirect(path);
  }),
}));
vi.mock("@/lib/db/server", () => ({ createClient: vi.fn(), createDetachedClient: vi.fn() }));

const { createClient, createDetachedClient } = await import("@/lib/db/server");
const { GET } = await import("@/app/auth/confirm/route");

type Answer = { data: object; error: Error | null };
const fine: Answer = { data: {}, error: null };
const refused: Answer = { data: {}, error: Object.assign(new Error("no"), { code: "otp_expired" }) };

/** This browser's sign-in, and a client that has nothing to do with it. */
function connect({ verifyOtp = fine, exchangeCodeForSession = fine } = {}) {
  const browser = { exchangeCodeForSession: vi.fn(async () => exchangeCodeForSession) };
  const detached = { verifyOtp: vi.fn(async () => verifyOtp), signOut: vi.fn(async () => fine) };
  vi.mocked(createClient).mockResolvedValue({ auth: browser } as never);
  vi.mocked(createDetachedClient).mockReturnValue({ auth: detached } as never);
  return { browser, detached };
}

async function open(query: string): Promise<string> {
  try {
    await GET(new NextRequest(`https://salonflow.example/auth/confirm${query}`));
  } catch (error) {
    if (error instanceof Redirect) return error.message;
    throw error;
  }
  throw new Error("It led nowhere");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it("confirms an address without signing this browser in", async () => {
  // Somebody else may have signed up with it first, and chosen the password.
  const { detached } = connect();
  expect(await open("?token_hash=t0k3n")).toBe("/login?link=confirmed");
  expect(detached.verifyOtp).toHaveBeenCalledWith({ type: "email", token_hash: "t0k3n" });
  expect(detached.signOut).toHaveBeenCalledWith({ scope: "local" });
  expect(createClient).not.toHaveBeenCalled();
});

it("does the same for the code that Supabase's own email brings", async () => {
  // It comes from a page of theirs that has confirmed the address already.
  connect();
  expect(await open("?code=c0de")).toBe("/login?link=confirmed");
  expect(createClient).not.toHaveBeenCalled();
});

it("says so when a link to confirm an address is no good any more", async () => {
  const { detached } = connect({ verifyOtp: refused });
  expect(await open("?token_hash=0ld")).toBe("/login?link=expired");
  expect(detached.signOut).not.toHaveBeenCalled();
  expect(await open("?error=access_denied&error_code=otp_expired")).toBe("/login?link=expired");
});

it("needs this browser's session to choose a new password from a code", async () => {
  const { browser } = connect();
  expect(await open("?for=password&code=c0de")).toBe("/new-password");
  expect(browser.exchangeCodeForSession).toHaveBeenCalledWith("c0de");

  connect({ exchangeCodeForSession: refused });
  expect(await open("?for=password&code=c0de")).toBe("/forgot-password?link=expired");
  expect(await open("?for=password")).toBe("/forgot-password?link=expired");
});

it("has nothing to confirm in the demo", async () => {
  connect();
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
  expect(await open("?token_hash=t0k3n")).toBe("/login?link=expired");
  expect(createDetachedClient).not.toHaveBeenCalled();
});
