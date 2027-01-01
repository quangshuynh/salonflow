import { beforeAll, describe, expect, it } from "vitest";

import { mapSchedule, type BookingScheduleRow } from "@/features/booking/mappers";
import { findAvailability } from "@/features/scheduling/availability";
import { addDays, todayIn, toZoned, zonedToInstant } from "@/lib/time";

import { sql, sqlJson } from "./database";

/**
 * The app decides which times to offer; the database decides which to accept.
 * They are written in different languages against different time zone
 * libraries, and a customer should never meet the difference. For a week
 * around each clock change this asks both about every quarter hour, for every
 * person, and expects the same answer.
 */

const ZONES = [
  "America/Los_Angeles",
  "Europe/London",
  "Australia/Lord_Howe", // shifts by half an hour
  "America/Santiago", // shifts at midnight
  "Asia/Kathmandu", // never shifts, but sits 5:45 from UTC
];

const NOW = Date.now();

function slugFor(zone: string): string {
  return zone.toLowerCase().replace(/[^a-z]+/g, "-");
}

/** Dates in the coming year on which the zone's offset changes. */
function clockChanges(zone: string): string[] {
  const today = todayIn(zone, NOW);
  const noonOffset = (date: string) =>
    Date.parse(`${date}T12:00:00Z`) - zonedToInstant(date, 720, zone);
  return Array.from({ length: 340 }, (_, day) => addDays(today, day + 2)).filter(
    (date) => noonOffset(date) !== noonOffset(addDays(date, -1))
  );
}

type Fixture = { zone: string; slug: string; ranges: { from: string; days: number }[] };

const fixtures: Fixture[] = ZONES.map((zone) => {
  const changes = clockChanges(zone);
  const anchors = changes.length > 0 ? changes : [addDays(todayIn(zone, NOW), 10)];
  return {
    zone,
    slug: slugFor(zone),
    ranges: anchors.map((date) => ({ from: addDays(date, -3), days: 7 })),
  };
});

beforeAll(async () => {
  await sql(
    fixtures
      .map(
        ({ zone, slug, ranges }) => `
    do $$
    declare
      salon uuid; ana uuid; ben uuid; cas uuid; quick uuid; long uuid; guest uuid; anchor date;
    begin
      insert into businesses (name, slug, timezone, online_booking_enabled,
                              booking_interval_min, booking_min_notice_min, booking_max_advance_days)
        values ('${zone}', '${slug}', '${zone}', true, 15, 0, 365) returning id into salon;
      insert into business_hours (business_id, weekday, starts_min, ends_min)
        select salon, d, 540, 1020 from generate_series(0, 6) d;
      -- Around the clock, on the salon's hours, and with windows that open and
      -- close inside the hours that clock changes touch.
      insert into staff (business_id, name, role, follows_business_hours) values (salon, 'Ana', 'stylist', false) returning id into ana;
      insert into staff (business_id, name, role) values (salon, 'Ben', 'stylist') returning id into ben;
      insert into staff (business_id, name, role, follows_business_hours) values (salon, 'Cas', 'stylist', false) returning id into cas;
      insert into staff_hours (business_id, staff_id, weekday, starts_min, ends_min)
        select salon, ana, d, 0, 1440 from generate_series(0, 6) d
        union all select salon, cas, d, 0, 150 from generate_series(0, 6) d
        union all select salon, cas, d, 170, 1425 from generate_series(0, 6) d;
      insert into staff_breaks (business_id, staff_id, weekday, starts_min, ends_min)
        select salon, ben, d, 720, 750 from generate_series(0, 6) d
        union all select salon, cas, d, 75, 95 from generate_series(0, 6) d;
      insert into services (business_id, name, category, duration_min, price_cents)
        values (salon, 'Quick', 'hair', 45, 1000) returning id into quick;
      insert into services (business_id, name, category, duration_min, price_cents, buffer_before_min, buffer_after_min)
        values (salon, 'Long', 'hair', 90, 1000, 10, 20) returning id into long;
      insert into staff_services
        select salon, s.id, v.id from staff s, services v where s.business_id = salon and v.business_id = salon;
      insert into customers (business_id, name) values (salon, 'Guest') returning id into guest;

      foreach anchor in array array[${ranges.map(({ from }) => `'${from}'`).join(", ")}]::date[] loop
        insert into appointments (business_id, customer_id, staff_id, service_id, starts_at, ends_at, status)
          select salon, guest, ana, long,
                 private.local_instant(anchor + d, 240, '${zone}'),
                 private.local_instant(anchor + d, 240, '${zone}') + interval '90 minutes', 'confirmed'
            from generate_series(0, 6) d;
        -- Runs across the change itself.
        insert into appointments (business_id, customer_id, staff_id, service_id, starts_at, ends_at, status)
          values (salon, guest, cas, quick,
                  private.local_instant(anchor + 3, 30, '${zone}'),
                  private.local_instant(anchor + 3, 30, '${zone}') + interval '45 minutes', 'pending');
        insert into staff_time_off (business_id, staff_id, starts_at, ends_at)
          values (salon, ben, private.local_instant(anchor + 2, 840, '${zone}'),
                              private.local_instant(anchor + 2, 900, '${zone}'));
        insert into business_closures (business_id, starts_on, ends_on) values (salon, anchor + 5, anchor + 5);
      end loop;
    end
    $$;`
      )
      .join("\n")
  );
});

describe.each(fixtures)("what is offered in $zone", ({ zone, slug, ranges }) => {
  it.each(["Quick", "Long"])("is exactly what the database accepts: %s", async (service) => {
    for (const { from, days } of ranges) {
      const [schedule, accepted] = await Promise.all([
        sqlJson<BookingScheduleRow>(`
          select get_booking_schedule('${slug}', v.id, '${from}', ${days})
            from services v join businesses b on b.id = v.business_id
           where b.slug = '${slug}' and v.name = '${service}'`),
        // Every five minutes: also the times the page never offers.
        sqlJson<[number, string][]>(`
          select coalesce(json_agg(json_build_array(extract(epoch from t.starts) * 1000, s.id)), '[]')
            from businesses b
            join services v on v.business_id = b.id and v.name = '${service}'
            join staff s on s.business_id = b.id
            cross join generate_series(
              private.local_instant('${from}', 0, b.timezone),
              private.local_instant(date '${from}' + ${days}, 0, b.timezone) - interval '5 minutes',
              interval '5 minutes') as t (starts)
           where b.slug = '${slug}'
             and private.start_is_bookable(b, t.starts)
             and private.staff_can_take(s.id, b.timezone, t.starts,
                   t.starts + make_interval(mins => v.duration_min),
                   v.buffer_before_min, v.buffer_after_min)`),
      ]);

      const offered = findAvailability({ ...mapSchedule(schedule), from, days, now: NOW });
      const describeSlot = (startsAt: number, staffId: string) => {
        const { date, minutes } = toZoned(startsAt, zone);
        return `${date} ${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")} ${new Date(startsAt).toISOString()} ${staffId}`;
      };

      const fromApp = offered
        .flatMap(({ slots }) => slots.flatMap((slot) => slot.staffIds.map((id) => describeSlot(slot.startsAt, id))))
        .sort();
      const fromDatabase = accepted.map(([startsAt, id]) => describeSlot(startsAt, id)).sort();

      expect(fromApp).toEqual(fromDatabase);
      // Guards against both sides agreeing on nothing.
      expect(fromApp.length).toBeGreaterThan(300);
    }
  });
});
