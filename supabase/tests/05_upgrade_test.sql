-- What the migrations after 0003 did to an installation that already had
-- data: see upgrade/0003_legacy_rows.sql. Nothing may be lost, moved, or
-- silently switched on.

\set BIZ    '90000000-0000-4000-8000-0000000000b1'
\set OWNER  '90000000-0000-4000-8000-0000000000a1'
\set CUST   '90000000-0000-4000-8000-0000000000c1'
\set STAFF1 '90000000-0000-4000-8000-0000000000d1'
\set STAFF2 '90000000-0000-4000-8000-0000000000d2'
\set CUT    '90000000-0000-4000-8000-0000000000e1'
\set OPEN1  '90000000-0000-4000-8000-0000000000f1'
\set OPEN2  '90000000-0000-4000-8000-0000000000f2'
\set NEXT   '90000000-0000-4000-8000-0000000000f3'
\set GONE   '90000000-0000-4000-8000-0000000000f4'
\set DONE   '90000000-0000-4000-8000-0000000000f5'
\set LONG   '90000000-0000-4000-8000-0000000000f6'
\set EARLY  '90000000-0000-4000-8000-0000000000f7'
\set LATE   '90000000-0000-4000-8000-0000000000f8'

set role authenticated;
select test.sign_in(:'OWNER');

select test.eq((select count(*) from appointments), 9::bigint,
  'upgrade: every existing appointment survives');
select test.eq(
  (select starts_at from appointments where id = :'OPEN1'),
  '2026-02-03 17:00+00'::timestamptz,
  'upgrade: existing appointments keep their time');

-- ── Online booking stays off until the owner turns it on ─────────────────

select test.ok(not (select online_booking_enabled from businesses),
  'upgrade: online booking is off for an existing business');
select test.ok((select slug from businesses) is null,
  'upgrade: an existing business is not given a public address');

-- ── A plan ───────────────────────────────────────────────────────────────

select test.eq((select plan from subscriptions), 'preview',
  'upgrade: an existing business is on the free preview');
select test.ok((select staff_limit from subscriptions) is null,
  'upgrade: which doesn''t limit the team it already has');

-- ── Behaviour the salon already relied on ────────────────────────────────

select test.eq((select count(*) from business_hours), 7::bigint,
  'upgrade: existing businesses keep the hours the app advertised');
select test.ok(
  (select bool_and(starts_min = 480 and ends_min = 1140) from business_hours),
  'upgrade: those hours are 8 AM to 7 PM');
select test.eq((select count(*) from staff_services), 4::bigint,
  'upgrade: every existing staff member can still perform every service');
select test.ok((select bool_and(is_active) from staff),
  'upgrade: existing staff are active');
select test.ok((select bool_and(is_active) from services),
  'upgrade: existing services are active');

-- ── Double bookings that already existed ─────────────────────────────────

select test.eq(
  (select array_agg(id::text order by id) from appointments where overlap_allowed),
  array[:'OPEN1', :'OPEN2', :'LONG', :'EARLY', :'LATE'],
  'upgrade: exactly the open appointments that overlap another are marked');

-- ── Prices ───────────────────────────────────────────────────────────────

select test.eq((select price_cents from appointments where id = :'DONE'), 7000,
  'upgrade: finished appointments record what the service cost');

update services set price_cents = 9900 where id = :'CUT';

select test.eq((select price_cents from appointments where id = :'DONE'), 7000,
  'upgrade: a later price change leaves finished appointments alone');
select test.eq(
  (select total_spent_cents from customer_stats where customer_id = :'CUST'), 7000,
  'upgrade: customer spend is what was charged, not the new price');

reset role;
select test.sign_out();
