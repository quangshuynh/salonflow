import { beforeEach, expect, it, vi } from "vitest";

const jar = new Map<string, { value: string; options?: Record<string, unknown> }>();
let proto = "https";
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-proto": proto }),
  cookies: async () => ({
    getAll: () => [...jar].map(([name, { value }]) => ({ name, value })),
    set: (name: string, value: string, options?: Record<string, unknown>) =>
      void jar.set(name, { value, options }),
    delete: (name: string) => void jar.delete(name),
  }),
}));

const { createClient, forgetSession } = await import("@/lib/db/server");

const NAME = "sb-example-auth-token";
/** A token that says when it runs out, which is all that the client looks at. */
const token = (payload: object) =>
  ["{}", JSON.stringify(payload), "signature"].map((part) => Buffer.from(part).toString("base64url")).join(".");

beforeEach(() => {
  jar.clear();
  proto = "https";
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
});

/** Signs in with an answer from the auth service that is made up here. */
async function signIn() {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  vi.stubGlobal("fetch", async () =>
    Response.json({
      access_token: token({ exp, sub: "u1" }),
      refresh_token: "r3fr3sh",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: exp,
      user: { id: "u1", email: "rena@example.com" },
    })
  );
  const supabase = await createClient();
  await supabase.auth.signInWithPassword({ email: "rena@example.com", password: "a long enough one" });
  // The cookies are written once whoever listens has been told.
  await vi.waitFor(() => expect(jar.has(NAME)).toBe(true));
  vi.unstubAllGlobals();
  return jar.get(NAME)!.options;
}

it("keeps the session where no script can read it", async () => {
  expect(await signIn()).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
});

it("can still keep one on a developer's own machine", async () => {
  proto = "http";
  expect(await signIn()).toMatchObject({ httpOnly: true, secure: false });
});

it("forgets a session, in however many pieces it was kept, and nothing else", async () => {
  for (const name of [NAME, `${NAME}.0`, `${NAME}.1`, `${NAME}-code-verifier`, "theme", "salonflow_demo"]) {
    jar.set(name, { value: "x" });
  }
  await forgetSession();
  expect([...jar.keys()]).toEqual(["theme", "salonflow_demo"]);
});
