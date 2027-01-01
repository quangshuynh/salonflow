import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { recordingClient, rows } from "@/test/recording-client";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));

const { createClient } = await import("@/lib/db/server");
const { getCustomerById, searchCustomers } = await import("@/features/customers/queries");
const { createCustomer, findCustomers, updateCustomer, deleteCustomer } = await import(
  "@/features/customers/actions"
);

const supabase = vi.mocked(createClient);

const VALID = {
  name: "Avery Lee",
  email: "avery@example.com",
  phone: "555-0100",
};

/** Supabase looks configured; only the demo flag decides the data source. */
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  supabase.mockReset();
});

afterEach(() => vi.unstubAllEnvs());

describe("demo mode", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true"));

  it("serves the demo's customers without ever constructing a Supabase client", async () => {
    const { customers, total } = await searchCustomers({ text: "" });

    expect(total).toBeGreaterThan(customers.length);
    const names = customers.map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(supabase).not.toHaveBeenCalled();
  });

  it("finds a few people to pick from, by any part of their details", async () => {
    const { customers } = await findCustomers("555");
    expect(customers!.length).toBeGreaterThan(0);
    expect(customers!.length).toBeLessThanOrEqual(8);
    // Only what is needed to tell two people apart.
    expect(Object.keys(customers![0]).sort()).toEqual(["email", "id", "name", "phone"]);
  });

  it("refuses every mutation instead of pretending to save", async () => {
    const results = await Promise.all([
      createCustomer(VALID),
      updateCustomer("cus-1", VALID),
      deleteCustomer("cus-1"),
    ]);

    for (const result of results) expect(result.error).toMatch(/demo mode/i);
    expect(supabase).not.toHaveBeenCalled();
  });
});

describe("configured mode", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false"));

  it("surfaces a failed read rather than falling back to demo data", async () => {
    supabase.mockResolvedValue(
      recordingClient({ customers: { data: null, error: { message: "boom" } } }).client
    );

    await expect(searchCustomers({ text: "" })).rejects.toMatchObject({ message: "boom" });
    expect(supabase).toHaveBeenCalled();
  });

  it("looks for the words anywhere in a name, email or phone number", async () => {
    const { client, calls } = recordingClient({ customers: rows([]) });
    supabase.mockResolvedValue(client);
    await searchCustomers({ text: "lee" });
    const filter = calls.find(({ method }) => method === "or")?.args[0];
    for (const column of ["name", "email", "phone"]) expect(filter).toContain(column);
  });

  it("reports a failed search instead of finding nobody", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    supabase.mockResolvedValue(
      recordingClient({ customers: { data: null, error: { message: "boom" } } }).client
    );
    expect(await findCustomers("lee")).toEqual({ error: "Couldn't search customers. Try again." });
  });

  it("knows a malformed id in an address can't be a customer", async () => {
    expect(await getCustomerById("not-an-id")).toBeUndefined();
    expect(supabase).not.toHaveBeenCalled();
  });

  it("rejects a malformed customer id before opening a connection", async () => {
    const result = await updateCustomer("not-a-uuid", VALID);

    expect(result.error).toBe("Invalid customer.");
    expect(supabase).not.toHaveBeenCalled();
  });

  it("leaves out what a customer didn't give, instead of saving it as given", async () => {
    const saved = { data: { id: "7d1c0f0a-0000-4000-8000-000000000001" }, error: null };
    const { client, written } = recordingClient({
      customers: saved,
      profiles: { data: { business_id: "b-1" }, error: null },
    });
    supabase.mockResolvedValue(client);
    const walkIn = { name: "Bo", email: "", phone: "" };
    expect(await createCustomer(walkIn)).toEqual({});
    expect(await updateCustomer(saved.data.id, walkIn)).toEqual({});
    expect(written("customers", "insert")).toEqual([
      { business_id: "b-1", name: "Bo", email: null, phone: null },
    ]);
    expect(written("customers", "update")).toEqual([{ name: "Bo", email: null, phone: null }]);
  });

  it("rejects invalid form values before opening a connection", async () => {
    const result = await createCustomer({ ...VALID, email: "nope" });

    expect(result.error).toBe("Check the form for errors.");
    expect(supabase).not.toHaveBeenCalled();
  });
});
