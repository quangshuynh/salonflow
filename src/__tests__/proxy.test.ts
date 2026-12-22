import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

type Cookie = { name: string; value: string; options: object };
let user: { id: string } | null;

/** Whoever is asked renews the session, which is what an expired one gets. */
vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    { cookies }: { cookies: { setAll: (cookies: Cookie[], headers: HeadersInit) => void } }
  ) => ({
    auth: {
      getUser: async () => {
        cookies.setAll([{ name: "session", value: "renewed", options: { path: "/" } }], {
          "Cache-Control": "private, no-store",
        });
        return { data: { user } };
      },
    },
  }),
}));

const { proxy } = await import("@/proxy");
const visit = (path: string, init?: { method: string }) =>
  proxy(new NextRequest(`https://salonflow.example${path}`, init));

beforeEach(() => {
  user = null;
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
});

it("sends somebody who isn't signed in to sign in, and says where they were going", async () => {
  const answer = await visit("/customers?q=lee");
  const to = new URL(answer.headers.get("location")!);
  expect(to.pathname).toBe("/login");
  expect([...to.searchParams]).toEqual([["next", "/customers?q=lee"]]);
});

it("doesn't send a form that was being saved back to itself", async () => {
  const answer = await visit("/customers", { method: "POST" });
  expect(answer.headers.get("location")).toBe("https://salonflow.example/login");
});

it("keeps a renewed session when it sends somebody on", async () => {
  // The old one can't be renewed twice, so losing this signs them out.
  user = { id: "u1" };
  const answer = await visit("/login?next=/calendar");
  expect(answer.headers.get("location")).toBe("https://salonflow.example/dashboard");
  expect(answer.cookies.get("session")?.value).toBe("renewed");
});

it("never lets a shared cache keep an answer with a session in it", async () => {
  // Even the front page, which is otherwise the same for everybody.
  user = { id: "u1" };
  for (const path of ["/", "/calendar", "/login"]) {
    const answer = await visit(path);
    expect(answer.cookies.get("session")?.value, path).toBe("renewed");
    expect(answer.headers.get("cache-control"), path).toBe("private, no-store");
  }
});

it("lets everybody see what is public", async () => {
  for (const path of ["/", "/book/harbor-and-vine", "/new-password", "/forgot-password"]) {
    const answer = await visit(path);
    expect(answer.headers.get("location"), path).toBeNull();
  }
});

it("stays out of the way in the demo", async () => {
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
  const answer = await visit("/customers");
  expect(answer.headers.get("location")).toBeNull();
  expect(answer.cookies.getAll()).toEqual([]);
});
