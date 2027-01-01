import { expect, it } from "vitest";

import { simultaneously, sql, sqlJson } from "./database";

/** Counting first and adding afterwards lets two people through the same gap. */
it("never lets a team grow past its plan, however many are added at once", async () => {
  await sql(`
    with salon as (insert into businesses (name) values ('Full House') returning id)
    select id from salon;
    update subscriptions set staff_limit = 3
     where business_id = (select id from businesses where name = 'Full House');`);

  const results = await simultaneously(
    Array.from(
      { length: 10 },
      (_, i) => `
        insert into staff (business_id, name, role)
          select id, 'Person ${i}', 'stylist' from businesses where name = 'Full House';`
    )
  );
  const refused = results.flatMap((result) => (result.ok ? [] : [result.error]));

  expect(refused).toHaveLength(7);
  for (const error of refused) expect(error).toContain("staff_limit_reached");
  expect(
    await sqlJson<number>(`
      select count(*) from staff s join businesses b on b.id = s.business_id
       where b.name = 'Full House' and s.is_active`)
  ).toBe(3);
});
