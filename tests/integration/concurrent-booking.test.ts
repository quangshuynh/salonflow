import { beforeEach, describe, expect, it } from "vitest";

import { simultaneously, sql, sqlJson, type SqlResult } from "./database";

/**
 * Two customers can look at the same free time and both press "Confirm". What
 * happens next can only be tested with sessions that really run at once.
 */

const ROUND = { salon: "", count: 0 };

beforeEach(async () => {
  ROUND.count += 1;
  ROUND.salon = `race-${ROUND.count}`;
  await sql(`
    do $$
    declare salon uuid; cut uuid;
    begin
      insert into businesses (name, slug, timezone, online_booking_enabled, booking_min_notice_min)
        values ('Race', '${ROUND.salon}', 'UTC', true, 0) returning id into salon;
      insert into business_hours (business_id, weekday, starts_min, ends_min)
        select salon, d, 0, 1440 from generate_series(0, 6) d;
      insert into staff (business_id, name, role)
        select salon, n, 'stylist' from unnest(array['Ana', 'Ben', 'Cas']) n;
      insert into services (business_id, name, category, duration_min, price_cents)
        values (salon, 'Cut', 'hair', 60, 5000) returning id into cut;
      insert into staff_services select salon, s.id, cut from staff s where s.business_id = salon;
    end
    $$;`);
});

function book({
  token,
  hour = 10,
  staff,
  email,
}: {
  token: string;
  hour?: number;
  staff?: string;
  email: string;
}): string {
  const staffId = staff
    ? `(select id from staff where name = '${staff}' and business_id = b.id)`
    : "null";
  return `
    select create_booking('${ROUND.salon}', v.id, ${staffId},
             (current_date + 7 + time '${hour}:00') at time zone 'UTC',
             'Guest', '${email}', '555-0100', null, 5000, rpad('${token}', 43, '_'))
      from services v join businesses b on b.id = v.business_id
     where b.slug = '${ROUND.salon}';`;
}

function outcomes(results: SqlResult[]): { booked: string[]; refusals: string[] } {
  const booked: string[] = [];
  const refusals: string[] = [];
  for (const result of results) {
    if (result.ok) booked.push(JSON.parse(result.output).staff.name);
    else refusals.push(/ERROR:\s+(.*)/.exec(result.error)?.[1] ?? result.error);
  }
  return { booked: booked.sort(), refusals };
}

function countAppointments(): Promise<number> {
  return sqlJson<number>(`
    select count(*) from appointments a join businesses b on b.id = a.business_id
     where b.slug = '${ROUND.salon}'`);
}

const guests = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("many customers at once", () => {
  it("gives one person's time to exactly one of them", async () => {
    const results = await simultaneously(
      guests(12).map((i) => book({ token: `one-${i}`, staff: "Ana", email: `g${i}@example.com` }))
    );
    const { booked, refusals } = outcomes(results);

    expect(booked).toEqual(["Ana"]);
    expect(refusals).toEqual(Array(11).fill("slot_unavailable"));
    expect(await countAppointments()).toBe(1);
  });

  it("fills every available professional once, and no more", async () => {
    const results = await simultaneously(
      guests(12).map((i) => book({ token: `any-${i}`, email: `g${i}@example.com` }))
    );
    const { booked, refusals } = outcomes(results);

    expect(booked).toEqual(["Ana", "Ben", "Cas"]);
    expect(refusals).toEqual(Array(9).fill("slot_unavailable"));
  });

  it("leaves no trace of the ones that were refused", async () => {
    await simultaneously(
      guests(8).map((i) => book({ token: `trace-${i}`, staff: "Ana", email: `g${i}@example.com` }))
    );
    expect(
      await sqlJson<number>(`
        select count(*) from customers c join businesses b on b.id = c.business_id
         where b.slug = '${ROUND.salon}'`)
    ).toBe(1);
  });
});

describe("one customer, several requests", () => {
  it("books once when the same submission arrives eight times", async () => {
    const results = await simultaneously(
      guests(8).map(() => book({ token: "impatient", email: "g@example.com" }))
    );
    const { booked, refusals } = outcomes(results);

    expect(refusals).toEqual([]);
    // Everyone is told about the same booking, not merely a similar one.
    expect(new Set(booked).size).toBe(1);
    expect(booked).toHaveLength(8);
    expect(await countAppointments()).toBe(1);
  });

  it("makes one customer record for bookings made at the same moment", async () => {
    const results = await simultaneously(
      guests(5).map((i) =>
        book({ token: `hour-${i}`, hour: 8 + i * 2, email: i % 2 ? "New@Example.com" : "new@example.com" })
      )
    );
    expect(outcomes(results).refusals).toEqual([]);
    expect(
      await sqlJson<number>(`
        select count(*) from customers c join businesses b on b.id = c.business_id
         where b.slug = '${ROUND.salon}'`)
    ).toBe(1);
  });
});

describe("the salon and a customer at once", () => {
  it("sees a deliberate double booking that is still being saved", async () => {
    // The salon books over someone on purpose. That row is exempt from the
    // exclusion constraint, so only taking turns on the diary protects it.
    const salonBooks = sql(`
      begin;
      insert into customers (business_id, name)
        select id, 'Regular' from businesses where slug = '${ROUND.salon}';
      insert into appointments (business_id, customer_id, staff_id, service_id, starts_at, ends_at, status, overlap_allowed)
        select b.id, c.id, s.id, v.id,
               (current_date + 7 + time '10:00') at time zone 'UTC',
               (current_date + 7 + time '11:00') at time zone 'UTC', 'confirmed', true
          from businesses b
          join customers c on c.business_id = b.id
          join staff s on s.business_id = b.id and s.name = 'Ana'
          join services v on v.business_id = b.id
         where b.slug = '${ROUND.salon}';
      select pg_advisory_lock(7770002);
      select pg_sleep(1.5);
      commit;`);
    // Arrives while the salon's transaction is open.
    await sql(`
      do $$
      begin
        for i in 1..500 loop
          exit when exists (select 1 from pg_locks where locktype = 'advisory' and granted and objid = 7770002);
          perform pg_sleep(0.02);
        end loop;
      end
      $$;`);
    const customer = await simultaneously([
      book({ token: "during", staff: "Ana", email: "g@example.com" }),
    ]);
    await salonBooks;

    expect(outcomes(customer).refusals).toEqual(["slot_unavailable"]);
    expect(await countAppointments()).toBe(1);
  });
});
