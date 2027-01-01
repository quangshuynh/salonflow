import { beforeAll, describe, expect, it } from "vitest";

import { everyOwner, readAll, stranger, type Owner, type Row } from "./salons";

/**
 * Three salons on one database, each owner signed in for real and going
 * through the same API the app does. Nothing here is told which salon it is:
 * the database works that out from who is asking (row-level security), and
 * these tests try to talk it out of that.
 *
 * supabase/tests/50_access_matrix_test.sql checks the same rules from inside
 * PostgreSQL, and fails when a table is added that nobody listed.
 */

/** Everything a salon owns, and a column of it to try to change. */
const TABLES: [table: string, column: string, value: unknown][] = [
  ["customers", "name", "Taken over"],
  ["staff", "name", "Taken over"],
  ["services", "name", "Taken over"],
  ["appointments", "staff_note", "Taken over"],
  ["staff_services", "service_id", "00000000-0000-4000-8000-000000000000"],
  ["business_hours", "ends_min", 1439],
  ["staff_hours", "ends_min", 1439],
  ["staff_breaks", "ends_min", 1439],
  ["business_closures", "reason", "Taken over"],
  ["staff_time_off", "reason", "Taken over"],
];
/** Written by the database or its operator, so nobody changes them from outside. */
const RECORDS: [table: string, column: string, value: unknown][] = [
  ["appointment_events", "actor", "customer"],
  ["notifications", "status", "sent"],
  ["subscriptions", "staff_limit", null],
];
const DENIED = "42501";

let owners: Owner[];
/** What each salon's owner sees in each table before anyone tries anything. */
const seen = new Map<Owner, Map<string, Row[]>>();

const rowsOf = (owner: Owner, table: string) => seen.get(owner)!.get(table)!;
/** Every owner against every other, all at once. */
const everyPair = (attempt: (owner: Owner, other: Owner) => Promise<void>) =>
  Promise.all(
    owners.flatMap((owner) =>
      owners.filter((other) => other !== owner).map((other) => attempt(owner, other))
    )
  );
const everyOwnerStillSees = (...tables: string[]) =>
  Promise.all(
    owners.flatMap((owner) =>
      tables.map(async (table) => {
        expect(await readAll(owner.client, table)).toEqual(rowsOf(owner, table));
      })
    )
  );

beforeAll(async () => {
  owners = await everyOwner();
  await Promise.all(
    owners.map(async (owner) => {
      const tables = [...TABLES, ...RECORDS].map(([name]) => name);
      const rows = await Promise.all(tables.map((table) => readAll(owner.client, table)));
      seen.set(owner, new Map(tables.map((table, index) => [table, rows[index]])));
    })
  );
});

describe.each([...TABLES, ...RECORDS])("%s", (table) => {
  it("shows every owner their own rows, and only those", () => {
    for (const owner of owners) {
      const rows = rowsOf(owner, table);
      expect(rows.length, `${owner.salon.name} has none, so this proves nothing`).toBeGreaterThan(0);
      expect(new Set(rows.map((row) => row.business_id))).toEqual(new Set([owner.businessId]));
    }
  });

  it("answers a request for another salon's rows with nothing", async () => {
    await everyPair(async (owner, other) => {
      const { data, error } = await owner.client
        .from(table)
        .select("*")
        .eq("business_id", other.businessId);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });
  });

  it("tells somebody who isn't signed in nothing", async () => {
    const { data } = await stranger().from(table).select("*").limit(1);
    expect(data ?? []).toEqual([]);
  });
});

describe.each(TABLES)("changing another salon's %s", (table, column, value) => {
  it("changes nothing", async () => {
    await everyPair(async (owner, other) => {
      const update = await owner.client
        .from(table)
        .update({ [column]: value })
        .eq("business_id", other.businessId)
        .select();
      expect(update.data ?? []).toEqual([]);

      const removal = await owner.client
        .from(table)
        .delete()
        .eq("business_id", other.businessId)
        .select();
      expect(removal.data ?? []).toEqual([]);
    });
    await everyOwnerStillSees(table);
  });

  it("can't be done by adding to it either", async () => {
    await everyPair(async (owner, other) => {
      const copy = { ...rowsOf(other, table)[0] };
      delete copy.id;
      delete copy.busy; // worked out by the database
      const { error } = await owner.client.from(table).insert(copy);
      expect(error?.code).toBe(DENIED);
    });
  });

  it("can't be done by giving away rows of one's own", async () => {
    await everyPair(async (owner, other) => {
      const { error } = await owner.client
        .from(table)
        .update({ business_id: other.businessId })
        .eq("business_id", owner.businessId);
      expect(error?.code).toBe(DENIED);
    });
  });
});

it.each(RECORDS)("lets nobody rewrite their own %s either", async (table, column, value) => {
  const [owner] = owners;
  const [row] = rowsOf(owner, table);
  const attempts = await Promise.all([
    owner.client.from(table).update({ [column]: value }).eq("business_id", owner.businessId),
    owner.client.from(table).delete().eq("business_id", owner.businessId),
    owner.client.from(table).insert({ ...row, id: undefined }),
  ]);
  expect(attempts.map(({ error }) => error?.code)).toEqual([DENIED, DENIED, DENIED]);
});

describe("an appointment", () => {
  it("can't be tied to another salon's customer, staff or service", async () => {
    await everyPair(async (owner, other) => {
      const mine = rowsOf(owner, "appointments")[0];
      const theirs = rowsOf(other, "appointments")[0];
      for (const column of ["customer_id", "staff_id", "service_id"]) {
        const { error } = await owner.client
          .from("appointments")
          .update({ [column]: theirs[column] })
          .eq("id", mine.id);
        expect(error?.code, column).toBe("23503");
      }
    });
  });
});

describe("functions that take a staff member or a service", () => {
  it("refuse another salon's", async () => {
    await everyPair(async (owner, other) => {
      const [myStaff] = rowsOf(owner, "staff");
      const [theirStaff] = rowsOf(other, "staff");
      const [theirService] = rowsOf(other, "services");
      const attempts = await Promise.all([
        owner.client.rpc("save_staff_schedule", {
          target_staff_id: theirStaff.id,
          use_business_hours: true,
          hours: [],
          breaks: [],
        }),
        owner.client.rpc("set_staff_services", {
          target_staff_id: theirStaff.id,
          service_ids: [],
        }),
        owner.client.rpc("set_staff_services", {
          target_staff_id: myStaff.id,
          service_ids: [theirService.id],
        }),
        owner.client.rpc("set_service_staff", {
          target_service_id: theirService.id,
          staff_ids: [],
        }),
      ]);
      expect(attempts.filter(({ error }) => error === null)).toEqual([]);
    });
    await everyOwnerStillSees("staff", "staff_services", "staff_hours", "staff_breaks");
  });
});

describe("the salon itself", () => {
  it("is all an owner sees, and all they can change", async () => {
    for (const owner of owners) {
      const { data } = await owner.client.from("businesses").select("id, name");
      expect(data).toEqual([{ id: owner.businessId, name: owner.salon.name }]);
    }
    await everyPair(async (owner, other) => {
      const { data } = await owner.client
        .from("businesses")
        .update({ name: "Taken over" })
        .eq("id", other.businessId)
        .select("id");
      expect(data ?? []).toEqual([]);
    });
  });

  it("can't be swapped for another by editing one's own profile", async () => {
    await everyPair(async (owner, other) => {
      await owner.client
        .from("profiles")
        .update({ business_id: other.businessId })
        .eq("business_id", owner.businessId);
      const { data } = await owner.client.from("profiles").select("business_id");
      expect(data).toEqual([{ business_id: owner.businessId }]);
    });
  });
});

describe("somebody who goes to two of the salons", () => {
  it("is a different customer at each, with only that salon's visits", async () => {
    const [harbor, northside] = await Promise.all(
      ["harbor", "northside"].map(async (key) => {
        const owner = owners.find(({ salon }) => salon.key === key)!;
        const { data } = await owner.client
          .from("customers")
          .select("id, business_id, appointments(business_id)")
          .eq("email", "casey.morgan@example.com");
        expect(data).toHaveLength(1);
        const { id, business_id, appointments } = data![0];
        expect(appointments.length).toBeGreaterThan(0);
        expect(new Set(appointments.map((item) => item.business_id))).toEqual(new Set([business_id]));
        return id;
      })
    );
    expect(harbor).not.toBe(northside);
  });

  it("isn't given away by a phone number two people share", async () => {
    const found = await Promise.all(
      owners.map(async ({ client }) => {
        const { data } = await client.from("customers").select("name").eq("phone", "(555) 010-7100");
        return data!.map(({ name }) => name);
      })
    );
    expect(found).toEqual([["Dale Whitcomb"], ["Terrence Whitcomb"], []]);
  });
});
