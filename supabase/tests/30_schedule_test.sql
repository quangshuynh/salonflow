-- Opening hours, staff schedules, breaks, closures, and time off: what the
-- database accepts, and that none of it crosses a tenant boundary.

\set BIZ_E    '30000000-0000-4000-8000-0000000000b1'
\set BIZ_F    '30000000-0000-4000-8000-0000000000b2'
\set USER_E   '30000000-0000-4000-8000-0000000000a1'
\set USER_F   '30000000-0000-4000-8000-0000000000a2'
\set STAFF_E  '30000000-0000-4000-8000-0000000000d1'
\set STAFF_E2 '30000000-0000-4000-8000-0000000000d2'
\set STAFF_F  '30000000-0000-4000-8000-0000000000d3'
\set SVC_E    '30000000-0000-4000-8000-0000000000e1'
\set SVC_F    '30000000-0000-4000-8000-0000000000e2'

insert into auth.users (id, email) values
  (:'USER_E', 'owner@salon-e.example'),
  (:'USER_F', 'owner@salon-f.example');
insert into businesses (id, name, timezone) values
  (:'BIZ_E', 'Salon E', 'America/Los_Angeles'),
  (:'BIZ_F', 'Salon F', 'Europe/London');
insert into profiles (id, business_id, full_name) values
  (:'USER_E', :'BIZ_E', 'Owner E'),
  (:'USER_F', :'BIZ_F', 'Owner F');
insert into staff (id, business_id, name, role) values
  (:'STAFF_E',  :'BIZ_E', 'Stylist E', 'stylist'),
  (:'STAFF_E2', :'BIZ_E', 'Barber E', 'barber'),
  (:'STAFF_F',  :'BIZ_F', 'Stylist F', 'stylist');
insert into services (id, business_id, name, category, duration_min, price_cents) values
  (:'SVC_E', :'BIZ_E', 'Cut E', 'hair', 45, 5000),
  (:'SVC_F', :'BIZ_F', 'Cut F', 'hair', 45, 5000);
insert into business_hours (business_id, weekday, starts_min, ends_min) values
  (:'BIZ_F', 1, 540, 1020);
insert into staff_services (business_id, staff_id, service_id) values
  (:'BIZ_F', :'STAFF_F', :'SVC_F');

set role authenticated;
select test.sign_in(:'USER_E');

-- ── Business settings are checked where they are stored ──────────────────

select test.raises(
  $$update businesses set timezone = 'Mars/Olympus_Mons'$$, '22023',
  'timezone: a zone PostgreSQL cannot resolve is refused');
select test.raises(
  $$update businesses set timezone = 'ABC5'$$, '22023',
  'timezone: a POSIX offset string is refused, because browsers reject it');
select test.raises(
  $$update businesses set slug = 'Not A Slug'$$, '23514',
  'slug: spaces and capitals are refused');
select test.raises(
  $$update businesses set slug = '-salon-'$$, '23514',
  'slug: leading and trailing hyphens are refused');
select test.raises(
  $$update businesses set online_booking_enabled = true$$, '23514',
  'online booking: cannot be on without a public address');
select test.eq(
  test.affected($$update businesses set slug = 'salon-e', online_booking_enabled = true$$),
  1::bigint, 'online booking: an owner can switch it on with an address');
select test.raises(
  $$update businesses set timezone = 'UTC'$$, '23514',
  'online booking: cannot be on while the time zone is still to be chosen');
select test.raises(
  $$update businesses set booking_interval_min = 7$$, '23514',
  'booking rules: an interval that does not divide an hour is refused');

select test.sign_in(:'USER_F');
select test.raises(
  $$update businesses set slug = 'salon-e'$$, '23505',
  'slug: two salons cannot share a public address');
select test.sign_in(:'USER_E');

-- ── Opening hours ────────────────────────────────────────────────────────

select replace_business_hours('[
  {"weekday": 1, "starts_min": 540, "ends_min": 720},
  {"weekday": 1, "starts_min": 780, "ends_min": 1080},
  {"weekday": 2, "starts_min": 540, "ends_min": 1080}
]');
select test.eq((select count(*) from business_hours), 3::bigint,
  'hours: a week with a split day is saved');

select test.raises($$select replace_business_hours('[
    {"weekday": 3, "starts_min": 540, "ends_min": 800},
    {"weekday": 3, "starts_min": 700, "ends_min": 1080}
  ]')$$, '23P01', 'hours: overlapping windows on one day are refused');
select test.raises($$select replace_business_hours('[
    {"weekday": 3, "starts_min": 540, "ends_min": 720},
    {"weekday": 3, "starts_min": 720, "ends_min": 1080}
  ]')$$, '23P01', 'hours: windows that touch are refused, so one window is one stretch');
select test.raises($$select replace_business_hours('[
    {"weekday": 3, "starts_min": 900, "ends_min": 600}
  ]')$$, '23514', 'hours: closing before opening is refused');
select test.raises($$select replace_business_hours('[
    {"weekday": 7, "starts_min": 540, "ends_min": 600}
  ]')$$, '23514', 'hours: there is no eighth weekday');
select test.raises($$select replace_business_hours(null)$$, '22023',
  'hours: a missing payload is refused instead of closing the salon all week');
select test.raises($$select replace_business_hours('{"weekday": 1}')$$, '22023',
  'hours: anything but a list is refused');

select test.eq((select count(*) from business_hours), 3::bigint,
  'hours: a refused week leaves the previous one in place');

select replace_business_hours('[]');
select test.eq((select count(*) from business_hours), 0::bigint,
  'hours: an explicitly empty week is allowed');

-- ── Staff schedules ──────────────────────────────────────────────────────

select save_staff_schedule(:'STAFF_E', false,
  '[{"weekday": 1, "starts_min": 600, "ends_min": 900}]',
  '[{"weekday": 1, "starts_min": 720, "ends_min": 750}]');
select test.ok(
  (select not follows_business_hours from staff where id = :'STAFF_E'),
  'staff schedule: own hours replace the salon''s');
select test.eq((select count(*) from staff_hours), 1::bigint,
  'staff schedule: hours are saved');
select test.eq((select count(*) from staff_breaks), 1::bigint,
  'staff schedule: breaks are saved');
select test.raises(
  format($$select save_staff_schedule(%L, true, null, '[]')$$, :'STAFF_E'), '22023',
  'staff schedule: a missing payload is refused');
select test.eq((select count(*) from staff_hours), 1::bigint,
  'staff schedule: a refused save changes nothing');

-- ── Who performs what ────────────────────────────────────────────────────

select set_staff_services(:'STAFF_E', array[:'SVC_E', :'SVC_E']::uuid[]);
select test.eq((select count(*) from staff_services), 1::bigint,
  'staff services: repeated ids are stored once');
select set_service_staff(:'SVC_E', array[:'STAFF_E', :'STAFF_E2']::uuid[]);
select test.eq((select count(*) from staff_services), 2::bigint,
  'staff services: can be edited from the service side too');
select set_staff_services(:'STAFF_E2', '{}');
select test.eq((select count(*) from staff_services), 1::bigint,
  'staff services: can be cleared');

-- ── Closures and time off ────────────────────────────────────────────────

insert into business_closures (business_id, starts_on, ends_on, reason)
  values (:'BIZ_E', '2026-12-25', '2026-12-26', 'Holidays');
insert into staff_time_off (business_id, staff_id, starts_at, ends_at, reason)
  values (:'BIZ_E', :'STAFF_E', '2026-07-01 07:00+00', '2026-07-08 07:00+00', 'Leave');
select test.raises(
  format($$insert into business_closures (business_id, starts_on, ends_on)
           values (%L, '2026-12-26', '2026-12-25')$$, :'BIZ_E'),
  '23514', 'closures: cannot end before they start');
select test.raises(
  format($$insert into staff_time_off (business_id, staff_id, starts_at, ends_at)
           values (%L, %L, '2026-07-01 07:00+00', '2026-07-01 07:00+00')$$,
         :'BIZ_E', :'STAFF_E'),
  '23514', 'time off: cannot be empty');

-- ── Another salon's schedule is out of reach ─────────────────────────────

select test.eq(
  (select count(*) from business_hours where business_id = :'BIZ_F')
  + (select count(*) from staff_services where business_id = :'BIZ_F'),
  0::bigint, 'isolation: salon F''s hours and assignments are not readable');
select test.raises(
  format($$insert into business_hours (business_id, weekday, starts_min, ends_min)
           values (%L, 5, 540, 600)$$, :'BIZ_F'),
  '42501', 'isolation: hours cannot be written into another salon');
select test.eq(
  test.affected(format('delete from business_hours where business_id = %L', :'BIZ_F')),
  0::bigint, 'isolation: another salon''s hours cannot be deleted');
select test.raises(
  format($$select save_staff_schedule(%L, false, '[]', '[]')$$, :'STAFF_F'),
  'P0002', 'isolation: another salon''s staff schedule cannot be replaced');
select test.raises(
  format($$select set_staff_services(%L, '{}')$$, :'STAFF_F'),
  'P0002', 'isolation: another salon''s staff cannot be reassigned');
select test.raises(
  format($$select set_staff_services(%L, array[%L]::uuid[])$$, :'STAFF_E', :'SVC_F'),
  '23503', 'isolation: own staff cannot be given another salon''s service');
select test.raises(
  format($$select set_service_staff(%L, array[%L]::uuid[])$$, :'SVC_E', :'STAFF_F'),
  '23503', 'isolation: own service cannot be given another salon''s staff');
select test.raises(
  format($$insert into staff_time_off (business_id, staff_id, starts_at, ends_at)
           values (%L, %L, '2026-07-01 07:00+00', '2026-07-02 07:00+00')$$,
         :'BIZ_E', :'STAFF_F'),
  '23503', 'isolation: time off cannot reference another salon''s staff');
select test.raises(
  format($$insert into staff_hours (business_id, staff_id, weekday, starts_min, ends_min)
           values (%L, %L, 1, 540, 600)$$, :'BIZ_E', :'STAFF_F'),
  '23503', 'isolation: hours cannot reference another salon''s staff');
select test.raises(
  format($$insert into staff_breaks (business_id, staff_id, weekday, starts_min, ends_min)
           values (%L, %L, 1, 540, 600)$$, :'BIZ_E', :'STAFF_F'),
  '23503', 'isolation: breaks cannot reference another salon''s staff');

-- ── Nobody signed in ─────────────────────────────────────────────────────

reset role;
select test.sign_out();
set role anon;

select test.eq(
  (select count(*) from business_hours) + (select count(*) from staff_hours)
  + (select count(*) from staff_breaks) + (select count(*) from business_closures)
  + (select count(*) from staff_time_off) + (select count(*) from staff_services),
  0::bigint, 'anon: reads no schedule data from the tables');
select test.raises($$select replace_business_hours('[]')$$, '42501',
  'anon: cannot call the schedule functions at all');
select test.raises(
  format($$select set_staff_services(%L, '{}')$$, :'STAFF_E'), '42501',
  'anon: cannot reassign services');

reset role;

-- Untouched by everything salon E tried above.
select test.eq((select count(*) from business_hours where business_id = :'BIZ_F'), 1::bigint,
  'isolation: salon F still has its hours');
select test.eq((select count(*) from staff_services where business_id = :'BIZ_F'), 1::bigint,
  'isolation: salon F still has its assignments');
