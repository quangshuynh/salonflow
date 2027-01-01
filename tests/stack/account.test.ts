import { randomBytes } from "node:crypto";

import { afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { connect, findStack } from "../../scripts/lib/local-stack.mjs";
import { everyOwner, readAll, type Owner } from "./salons";

/**
 * Taking the records away, and closing for good. Closing is tried on a salon
 * made for it, never on the three that everything else here depends on.
 */

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));

const { createClient } = await import("@/lib/db/server");
const { closeAccount, keepAccount } = await import("@/features/account/actions");
const { getExport } = await import("@/features/account/queries");
const { getBusinessSettings } = await import("@/features/settings/queries");
const { createStaff } = await import("@/features/staff/actions");

type Client = Awaited<ReturnType<typeof createClient>>;
const become = (client: unknown) => vi.mocked(createClient).mockResolvedValue(client as Client);

let owners: Owner[];

beforeAll(async () => {
  owners = await everyOwner();
});
beforeEach(() => {
  const { url, key } = inject("stack");
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", key);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const ids = (rows: { id: string }[]) => rows.map(({ id }) => id).sort();

describe("a salon's records", () => {
  it("come out whole, however many there are, and are nobody else's", async () => {
    for (const owner of owners) {
      become(owner.client);
      const [customers, appointments, staff, services] = await Promise.all(
        ["customers", "appointments", "staff", "services"].map((table) => readAll(owner.client, table))
      );
      const file = await getExport("everything.json");
      const all = JSON.parse(file!.body);
      expect(all.salon.name).toBe(owner.salon.name);
      expect(ids(all.customers)).toEqual(ids(customers as { id: string }[]));
      expect(ids(all.appointments)).toEqual(ids(appointments as { id: string }[]));
      expect(ids(all.team)).toEqual(ids(staff as { id: string }[]));
      expect(ids(all.services)).toEqual(ids(services as { id: string }[]));

      // One line each and one of headings. No note here has a line break in it.
      const lines = async (name: string) =>
        (await getExport(name))!.body.trimEnd().split("\r\n").length - 1;
      expect(await lines("customers.csv")).toBe(customers.length);
      expect(await lines("appointments.csv")).toBe(appointments.length);
    }
    // Otherwise none of this says anything about the API's limit on rows.
    const busiest = await Promise.all(owners.map(({ client }) => readAll(client, "appointments")));
    expect(Math.max(...busiest.map((rows) => rows.length))).toBeGreaterThan(1000);
  });

  it("offers no other file", async () => {
    become(owners[0].client);
    for (const name of ["profiles.csv", "constructor", "../customers.csv", ""]) {
      expect(await getExport(name), name).toBeNull();
    }
  });
});

/** Somebody who has just signed up, and the salon they made. */
async function signUp(name: string) {
  const client = connect(inject("stack"));
  const email = `${randomBytes(8).toString("hex")}@signup.example.com`;
  const password = randomBytes(18).toString("base64url");
  const { error } = await client.auth.signUp({ email, password });
  if (error) throw error;
  const made = await client.rpc("create_business_with_owner", {
    business_name: name,
    owner_name: "Sam Short",
    business_timezone: "America/Denver",
  });
  if (made.error) throw made.error;
  const signIn = () =>
    connect(inject("stack")).auth.signInWithPassword({ email, password });
  return { client, businessId: made.data as string, signIn };
}

describe("closing a salon", () => {
  it("can be undone until it is deleted, and then nothing of it is left", async () => {
    const { client, businessId, signIn } = await signUp("Short Lived");
    become(client);
    expect(await createStaff({ name: "Sam Short", role: "stylist", onlineBooking: true, serviceIds: [] })).toEqual({});
    expect((await getBusinessSettings()).account).toEqual({
      plan: "preview",
      staffLimit: null,
      deleteAfter: null,
    });

    expect((await closeAccount("Harbor & Vine Salon")).error).toMatch(/isn't your salon's name/);
    expect(await closeAccount("short lived")).toEqual({});
    const { deleteAfter } = (await getBusinessSettings()).account;
    const days = (Date.parse(deleteAfter!) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);

    expect(await keepAccount()).toEqual({});
    expect((await getBusinessSettings()).account.deleteAfter).toBeNull();
    expect(await closeAccount("Short Lived")).toEqual({});

    // Thirty days later, whoever runs SalonFlow clears out what has closed.
    const stack = findStack()!;
    const operator = connect({ url: stack.url, key: stack.secretKey });
    const others = async () =>
      Promise.all(
        ["businesses", "customers", "appointments", "staff"].map(async (table) => {
          const { count } = await operator
            .from(table)
            .select("*", { count: "exact", head: true })
            .neq(table === "businesses" ? "id" : "business_id", businessId);
          return count;
        })
      );
    const before = await others();

    expect((await operator.rpc("delete_closed_accounts")).data).toBe(0);
    expect((await signIn()).error).toBeNull();

    await operator
      .from("account_closures")
      .update({ delete_after: new Date(Date.now() - 1000).toISOString() })
      .eq("business_id", businessId);
    expect((await operator.rpc("delete_closed_accounts")).data).toBe(1);

    const { count } = await operator
      .from("businesses")
      .select("*", { count: "exact", head: true })
      .eq("id", businessId);
    expect(count).toBe(0);
    expect((await signIn()).error?.message).toMatch(/invalid login/i);
    expect(await others()).toEqual(before);
  });

  it("isn't something a salon can do to another, or hurry along", async () => {
    const [owner] = owners;
    const attempt = await owner.client.rpc("delete_closed_accounts");
    expect(attempt.error?.code).toBe("42501");
    const { data } = await owner.client.from("account_closures").select("*");
    expect(data).toEqual([]);
  });
});
