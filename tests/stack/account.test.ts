import { afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { everyOwner, readAll, type Owner } from "./salons";

/** Taking the records away. */

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/db/server", () => ({ createClient: vi.fn() }));

const { createClient } = await import("@/lib/db/server");
const { getExport } = await import("@/features/account/queries");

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
