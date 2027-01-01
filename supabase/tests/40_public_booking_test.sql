-- Booking without an account, as `anon` — the role a stranger's browser has.
-- What the public functions reveal, what they accept, and what they refuse.
--
-- Dates are relative to now, because the notice and advance rules are.

\set SALON    '40000000-0000-4000-8000-0000000000b1'
\set PAUSED   '40000000-0000-4000-8000-0000000000b2'
\set OTHER    '40000000-0000-4000-8000-0000000000b3'
\set OWNER    '40000000-0000-4000-8000-0000000000a1'
\set OWNER_P  '40000000-0000-4000-8000-0000000000a2'
\set NADIA    '40000000-0000-4000-8000-0000000000c1'
\set NADIA_O  '40000000-0000-4000-8000-0000000000c2'
\set ANA      '40000000-0000-4000-8000-0000000000d1'
\set BEN      '40000000-0000-4000-8000-0000000000d2'
\set CLEO     '40000000-0000-4000-8000-0000000000d3'
\set OTTO     '40000000-0000-4000-8000-0000000000d4'
\set LEO      '40000000-0000-4000-8000-0000000000d6'
\set PIA      '40000000-0000-4000-8000-0000000000d7'
\set CUT      '40000000-0000-4000-8000-0000000000e1'
\set COLOR    '40000000-0000-4000-8000-0000000000e2'
\set HIDDEN   '40000000-0000-4000-8000-0000000000e3'
\set RETIRED  '40000000-0000-4000-8000-0000000000e4'
\set CUT_O    '40000000-0000-4000-8000-0000000000e5'
\set ORPHAN   '40000000-0000-4000-8000-0000000000e6'
\set CUT_P    '40000000-0000-4000-8000-0000000000e8'

insert into auth.users (id, email) values
  (:'OWNER', 'owner@public.example'), (:'OWNER_P', 'owner@paused.example');
insert into businesses
  (id, name, slug, timezone, online_booking_enabled, email, phone, address,
   booking_interval_min, booking_min_notice_min, booking_max_advance_days, booking_change_notice_min)
values
  (:'SALON', 'Public Salon', 'public-salon', 'America/Los_Angeles', true,
   'hello@public.example', '555-0100', '1 Main St', 30, 120, 60, 1440),
  (:'PAUSED', 'Paused Salon', 'paused-salon', 'America/Los_Angeles', false,
   'private@paused.example', '555-0199', null, 30, 120, 60, 1440),
  (:'OTHER', 'Other Salon', 'other-salon', 'America/New_York', true,
   null, null, null, 30, 120, 60, 1440);
insert into profiles (id, business_id, full_name) values
  (:'OWNER', :'SALON', 'Owner'), (:'OWNER_P', :'PAUSED', 'Paused Owner');
insert into customers (id, business_id, name, email, phone) values
  (:'NADIA',   :'SALON', 'Nadia Noor', 'nadia@example.com', '555-0111'),
  -- Same address at another salon, under the exact name used further down: the
  -- better match, if anything ever looked outside the salon being booked.
  (:'NADIA_O', :'OTHER', 'N. Noor', 'nadia@example.com', '555-0222');
insert into staff (id, business_id, name, role, online_booking, follows_business_hours) values
  (:'ANA',  :'SALON', 'Ana',  'stylist', true,  true),
  (:'BEN',  :'SALON', 'Ben',  'barber',  true,  false),
  (:'CLEO', :'SALON', 'Cleo', 'stylist', false, true),
  (:'OTTO', :'OTHER', 'Otto', 'stylist', true,  true);
insert into services
  (id, business_id, name, category, duration_min, price_cents, buffer_after_min, is_active, online_booking)
values
  (:'CUT',     :'SALON', 'Cut',     'hair', 60, 6000, 0,  true,  true),
  (:'COLOR',   :'SALON', 'Color',   'hair', 60, 9000, 30, true,  true),
  (:'HIDDEN',  :'SALON', 'Hidden',  'hair', 60, 6000, 0,  true,  false),
  (:'RETIRED', :'SALON', 'Retired', 'hair', 60, 6000, 0,  false, true),
  (:'ORPHAN',  :'SALON', 'Orphan',  'hair', 60, 6000, 0,  true,  true),
  (:'CUT_O',   :'OTHER', 'Cut O',   'hair', 60, 6000, 0,  true,  true);
insert into staff_services (business_id, staff_id, service_id) values
  (:'SALON', :'ANA', :'CUT'), (:'SALON', :'ANA', :'COLOR'),
  (:'SALON', :'BEN', :'CUT'), (:'SALON', :'CLEO', :'CUT'),
  (:'SALON', :'ANA', :'HIDDEN'), (:'SALON', :'ANA', :'RETIRED'),
  -- Only someone who isn't bookable online performs this one…
  (:'SALON', :'CLEO', :'ORPHAN'),
  (:'OTHER', :'OTTO', :'CUT_O');
insert into business_hours (business_id, weekday, starts_min, ends_min)
  select b, d, 540, 1020 from unnest(array[:'SALON', :'OTHER']::uuid[]) b, generate_series(0, 6) d;
insert into staff_hours (business_id, staff_id, weekday, starts_min, ends_min)
  select :'SALON', :'BEN', d, 720, 1200 from generate_series(0, 6) d;
insert into staff_breaks (business_id, staff_id, weekday, starts_min, ends_min)
  select :'SALON', :'ANA', d, 750, 780 from generate_series(0, 6) d;

-- …and Leo, who has left. He never has anything booked, so he would be the
-- first choice for anyone who doesn't mind.
insert into staff (id, business_id, name, role, is_active) values
  (:'LEO', :'SALON', 'Leo', 'stylist', false), (:'PIA', :'PAUSED', 'Pia', 'stylist', true);
insert into services (id, business_id, name, category, duration_min, price_cents)
  values (:'CUT_P', :'PAUSED', 'Cut P', 'hair', 60, 6000);
insert into staff_services (business_id, staff_id, service_id) values
  (:'SALON', :'LEO', :'CUT'), (:'SALON', :'LEO', :'ORPHAN'), (:'PAUSED', :'PIA', :'CUT_P');

-- A salon that is open around the clock.
insert into businesses (id, name, slug, timezone, online_booking_enabled, booking_interval_min, booking_min_notice_min)
  values ('40000000-0000-4000-8000-0000000000b4', 'All Night', 'all-night', 'Atlantic/Reykjavik', true, 30, 120);
insert into staff (id, business_id, name, role)
  values ('40000000-0000-4000-8000-0000000000d5', '40000000-0000-4000-8000-0000000000b4', 'Nox', 'barber');
insert into services (id, business_id, name, category, duration_min, price_cents)
  values ('40000000-0000-4000-8000-0000000000e7', '40000000-0000-4000-8000-0000000000b4', 'Cut', 'hair', 60, 6000);
insert into staff_services values
  ('40000000-0000-4000-8000-0000000000b4', '40000000-0000-4000-8000-0000000000d5', '40000000-0000-4000-8000-0000000000e7');
insert into business_hours (business_id, weekday, starts_min, ends_min)
  select '40000000-0000-4000-8000-0000000000b4', d, 0, 1440 from generate_series(0, 6) d;

-- Wall-clock helper: `day(7, '10:00')` is 10 AM in Los Angeles a week from now.
create function test.la(days integer, wall time) returns timestamptz
language sql stable as $$
  select ((now() at time zone 'America/Los_Angeles')::date + days + wall)
         at time zone 'America/Los_Angeles'
$$;
-- 43 characters, like the 32 random bytes a browser generates.
create function test.token(label text) returns text
language sql immutable as $$ select rpad(label, 43, '_') $$;

insert into business_closures (business_id, starts_on, ends_on, reason)
  values (:'SALON', (now() at time zone 'America/Los_Angeles')::date + 20,
          (now() at time zone 'America/Los_Angeles')::date + 20, 'Staff training');
insert into staff_time_off (business_id, staff_id, starts_at, ends_at, reason)
  values (:'SALON', :'ANA', test.la(9, '09:00'), test.la(9, '17:00'), 'Medical');

-- Shorthand for a booking that differs from a valid one in one respect.
create function test.book_online(
  token text, starts timestamptz, service uuid default '40000000-0000-4000-8000-0000000000e1',
  staff uuid default null, email text default 'new@example.com',
  slug text default 'public-salon', price integer default 6000,
  name text default 'Nora New', phone text default '555-0123', note text default null
) returns jsonb language sql as $$
  select public.create_booking(slug, service, staff, starts, name, email, phone, note, price, test.token(token))
$$;

set role anon;

-- ═════════════════════════════════════════════════════════════════════════
-- What the page reveals
-- ═════════════════════════════════════════════════════════════════════════

select test.eq(get_booking_page('public-salon') ->> 'name', 'Public Salon',
  'page: a published salon can be opened by anyone');
select test.eq(
  (select array_agg(s ->> 'name' order by s ->> 'name')
     from jsonb_array_elements(get_booking_page('public-salon') -> 'services') s),
  array['Color', 'Cut'],
  'page: lists only services a customer could actually book');
select test.eq(
  (select array_agg(s ->> 'name' order by s ->> 'name')
     from jsonb_array_elements(get_booking_page('public-salon') -> 'staff') s),
  array['Ana', 'Ben'],
  'page: lists only staff who take online bookings');
select test.eq(
  (select array_agg(k order by k) from jsonb_object_keys(get_booking_page('public-salon')) k),
  array['about', 'accepting_bookings', 'address', 'auto_confirm', 'brand_color',
        'change_notice_min', 'closures', 'email', 'hours', 'max_advance_days',
        'name', 'phone', 'services', 'slug', 'staff', 'timezone'],
  'page: reveals exactly these fields and nothing added since');
select test.ok(get_booking_page('public-salon')::text not like '%' || :'SALON' || '%',
  'page: does not reveal the salon''s internal id');
select test.ok(get_booking_page('paused-salon') is null,
  'page: a salon that has not switched booking on is indistinguishable…');
select test.ok(get_booking_page('no-such-salon') is null, 'page: …from one that does not exist');

-- ── The schedule behind it ───────────────────────────────────────────────

select test.eq(
  (select array_agg(s ->> 'id' order by s ->> 'id')
     from jsonb_array_elements(
       get_booking_schedule('public-salon', :'CUT', test.la(7, '00:00')::date, 7) -> 'staff') s),
  array[:'ANA', :'BEN'], 'schedule: covers the people who perform the service');
select test.ok(
  get_booking_schedule('public-salon', :'CUT', test.la(7, '00:00')::date, 7)::text !~* 'medical|nadia|training',
  'schedule: gives no reasons and no names');
select test.ok(get_booking_schedule('paused-salon', :'CUT_P', test.la(7, '00:00')::date, 7) is null,
  'schedule: not available while booking is off');
select test.ok(get_booking_schedule('public-salon', :'HIDDEN', test.la(7, '00:00')::date, 7) is null,
  'schedule: not available for a service that is not on the page');

-- The app works out times with its own copy of the world's clock rules.
select test.eq(
  get_booking_schedule('public-salon', :'CUT', test.la(7, '00:00')::date, 2) -> 'noons',
  to_jsonb(array[test.la(7, '12:00'), test.la(8, '12:00')]),
  'schedule: says when it takes noon to be, so that a difference shows');
select test.eq(
  jsonb_array_length(get_booking_schedule('public-salon', :'CUT', test.la(59, '00:00')::date, 7) -> 'noons'),
  2, 'schedule: and stops at the last day that can be booked');

-- How busy somebody was last year is nobody's business, however it is asked.
reset role;
insert into appointments (business_id, customer_id, staff_id, service_id, starts_at, ends_at, status)
select :'SALON', :'NADIA', :'ANA', :'CUT', test.la(d, '10:00'), test.la(d, '11:00'), 'confirmed'
  from unnest(array[-40, 100]) d;
set role anon;
create function pg_temp.seen(service uuid, day date) returns bigint language sql as $$
  select count(*)
    from jsonb_array_elements(public.get_booking_schedule('public-salon', service, day, 62) -> 'staff') s,
         jsonb_array_elements(s -> 'busy') stretch
   where (stretch ->> 0)::timestamptz not between test.la(-2, '00:00') and test.la(62, '00:00')
$$;
select test.eq(pg_temp.seen(:'CUT', null), 0::bigint, 'schedule: without a date, only what can be booked');
select test.eq(pg_temp.seen(:'CUT', test.la(-41, '00:00')::date), 0::bigint, 'schedule: nothing of the past');
select test.eq(pg_temp.seen(:'CUT', test.la(99, '00:00')::date), 0::bigint, 'schedule: nor of what is too far off');
select test.eq(pg_temp.seen(:'CUT', '-infinity') + pg_temp.seen(:'CUT', 'infinity'), 0::bigint,
  'schedule: whatever the date');
reset role;
delete from appointments where business_id = :'SALON' and source = 'staff';
set role anon;

-- ═════════════════════════════════════════════════════════════════════════
-- Booking
-- ═════════════════════════════════════════════════════════════════════════

select test.book_online('first', test.la(7, '10:00'), staff => :'ANA', note => 'First visit') as first \gset

select test.eq(:'first'::jsonb ->> 'status', 'confirmed', 'book: is confirmed straight away');
select test.eq(:'first'::jsonb -> 'staff' ->> 'name', 'Ana', 'book: goes to the person asked for');
select test.eq((:'first'::jsonb ->> 'starts_at')::timestamptz, test.la(7, '10:00'),
  'book: at the time asked for');
select test.eq(
  (:'first'::jsonb ->> 'ends_at')::timestamptz, test.la(7, '11:00'),
  'book: the length comes from the service, not the customer');

-- ── Sending the same thing twice ─────────────────────────────────────────

select test.eq(
  test.book_online('first', test.la(7, '10:00'), staff => :'ANA') ->> 'starts_at',
  :'first'::jsonb ->> 'starts_at',
  'repeat: the same submission gets the booking it already made');
reset role;
select test.eq(
  (select count(*) from appointments where business_id = :'SALON'), 1::bigint,
  'repeat: and does not make another');
set role anon;
select test.raises_message(
  format($$select test.book_online('first', test.la(7, '13:00'), slug => 'other-salon', service => %L)$$, :'CUT_O'),
  'invalid_link', 'repeat: at another salon it is no repeat, and nothing it may know about');

-- ── Times that can't be had ──────────────────────────────────────────────

select test.raises_message(
  format($$select test.book_online('x1', test.la(7, '10:00'), staff => %L)$$, :'ANA'),
  'slot_unavailable', 'refuse: a time that is already taken');
select test.raises_message(
  format($$select test.book_online('x2', test.la(7, '10:30'), staff => %L)$$, :'ANA'),
  'slot_unavailable', 'refuse: a time that overlaps one already taken');
select test.raises_message(
  format($$select test.book_online('x3', test.la(7, '08:00'), staff => %L)$$, :'ANA'),
  'slot_unavailable', 'refuse: before opening');
select test.raises_message(
  format($$select test.book_online('x4', test.la(7, '16:30'), staff => %L)$$, :'ANA'),
  'slot_unavailable', 'refuse: an appointment that would run past closing');
select test.raises_message(
  format($$select test.book_online('x5', test.la(8, '12:00'), staff => %L)$$, :'ANA'),
  'slot_unavailable', 'refuse: an appointment that would run into a break');
select test.raises_message(
  format($$select test.book_online('x6', test.la(9, '10:00'), staff => %L)$$, :'ANA'),
  'slot_unavailable', 'refuse: while the person is on leave');
select test.raises_message(
  $$select test.book_online('x7', test.la(20, '13:00'))$$,
  'slot_unavailable', 'refuse: on a day the salon is closed');
-- Checked at a salon that never closes, so the only possible objection to
-- these whole hours is the two hours' notice.
select test.raises_message(
  $$select test.book_online('x8', date_trunc('hour', now()) + interval '1 hour',
      slug => 'all-night', service => '40000000-0000-4000-8000-0000000000e7')$$,
  'slot_unavailable', 'refuse: inside the notice period');
select test.eq(
  test.book_online('x8b', date_trunc('hour', now()) + interval '3 hours',
    slug => 'all-night', service => '40000000-0000-4000-8000-0000000000e7') ->> 'status',
  'confirmed', 'accept: just outside it');
select test.raises_message(
  $$select test.book_online('x9', test.la(-3, '13:00'))$$,
  'slot_unavailable', 'refuse: in the past');
select test.raises_message(
  $$select test.book_online('x10', test.la(61, '13:00'))$$,
  'slot_unavailable', 'refuse: further ahead than the salon allows');
select test.eq(
  test.book_online('edge', test.la(60, '13:00'), email => 'edge@example.com') ->> 'status', 'confirmed',
  'accept: on the last day the salon allows');
select test.raises_message(
  $$select test.book_online('x11', test.la(7, '13:10'))$$,
  'slot_unavailable', 'refuse: a start time that is not on the salon''s grid');
select test.raises_message(
  $$select test.book_online('x12', null)$$,
  'slot_unavailable', 'refuse: no time at all');

-- ── Services and people that can't be had ────────────────────────────────

select test.raises_message(
  format($$select test.book_online('y1', test.la(7, '14:00'), service => %L)$$, :'HIDDEN'),
  'service_unavailable', 'refuse: a service the salon books itself');
select test.raises_message(
  format($$select test.book_online('y2', test.la(7, '14:00'), service => %L)$$, :'RETIRED'),
  'service_unavailable', 'refuse: a service that has been retired');
select test.raises_message(
  format($$select test.book_online('y3', test.la(7, '14:00'), service => %L)$$, :'CUT_O'),
  'service_unavailable', 'refuse: another salon''s service');
select test.raises_message(
  format($$select test.book_online('y4', test.la(7, '14:00'), staff => %L)$$, :'OTTO'),
  'slot_unavailable', 'refuse: another salon''s staff');
select test.raises_message(
  format($$select test.book_online('y5', test.la(7, '14:00'), staff => %L)$$, :'CLEO'),
  'slot_unavailable', 'refuse: staff who do not take online bookings');
select test.raises_message(
  format($$select test.book_online('y5b', test.la(7, '14:00'), staff => %L)$$, :'LEO'),
  'slot_unavailable', 'refuse: staff who have left');
select test.raises_message(
  format($$select test.book_online('y6', test.la(7, '14:00'), service => %L, staff => %L, price => 9000)$$, :'COLOR', :'BEN'),
  'slot_unavailable', 'refuse: staff who do not perform the service');
select test.raises_message(
  $$select test.book_online('y7', test.la(7, '14:00'), price => 5000)$$,
  'price_changed', 'refuse: a price other than the one the customer was shown');
select test.raises_message(
  $$select test.book_online('y8', test.la(7, '14:00'), slug => 'paused-salon')$$,
  'booking_closed', 'refuse: a salon that is not taking bookings');

-- ── Contact details ──────────────────────────────────────────────────────

select test.raises_message($$select test.book_online('z1', test.la(7, '14:00'), name => '  ')$$,
  'invalid_contact', 'refuse: no name');
select test.raises_message($$select test.book_online('z2', test.la(7, '14:00'), email => 'nope')$$,
  'invalid_contact', 'refuse: an address that is not one');
select test.raises_message($$select test.book_online('z3', test.la(7, '14:00'), phone => 'call me')$$,
  'invalid_contact', 'refuse: a phone number without digits');
select test.raises_message($$select test.book_online('z3', test.la(7, '14:00'), phone => '555-01 x2030')$$,
  'invalid_contact', 'refuse: an extension of half a number');
select test.raises_message($$select test.book_online('z4', test.la(7, '14:00'), note => repeat('x', 501))$$,
  'invalid_contact', 'refuse: an essay');
select test.raises_message(
  format($$select create_booking('public-salon', %L, null, test.la(7, '14:00'), 'N', 'n@example.com', '555-0123', null, 6000, 'short')$$, :'CUT'),
  'invalid_link', 'refuse: a link that could be guessed');

-- ── Anyone available ─────────────────────────────────────────────────────
-- At noon a week from now Ana has one appointment that day and Ben has none.

select test.eq(
  test.book_online('any1', test.la(7, '14:00'), email => 'any@example.com') -> 'staff' ->> 'name', 'Ben',
  'anyone: goes to whoever has the least booked that day');
select test.eq(
  test.book_online('any2', test.la(7, '14:00'), email => 'any@example.com') -> 'staff' ->> 'name', 'Ana',
  'anyone: falls back to the next person who is free');
select test.raises_message(
  $$select test.book_online('any3', test.la(7, '14:00'), email => 'any@example.com')$$,
  'slot_unavailable', 'anyone: is refused once everyone is taken');

-- ── Whose record it lands on ─────────────────────────────────────────────

select test.book_online('match', test.la(8, '09:00'), email => 'NADIA@example.com', name => 'N. Noor', phone => '555-0999 x12') is not null as ok \gset
reset role;

select test.eq(
  (select customer_id from appointments where contact_name = 'N. Noor'), :'NADIA'::uuid,
  'customer: a known address is matched whatever its capitals');
select test.eq(
  (select row(name, email, phone)::text from customers where id = :'NADIA'),
  row('Nadia Noor', 'nadia@example.com', '555-0111')::text,
  'customer: an anonymous form does not overwrite the salon''s record');
select test.eq(
  (select contact_phone from appointments where contact_name = 'N. Noor'), '555-0999 x12',
  'customer: what they typed is kept with the booking instead');
select test.eq(
  (select count(*) from customers where business_id = :'SALON' and email = 'new@example.com'), 1::bigint,
  'customer: a new address becomes one new customer');
select test.eq(
  (select count(*) from appointments where business_id = :'OTHER'), 0::bigint,
  'customer: the same person at another salon is unaffected');
select test.eq(
  (select row(source, staff_requested, customer_note)::text from appointments
    where business_id = :'SALON' and starts_at = test.la(7, '10:00')),
  row('online', true, 'First visit')::text,
  'booking: says it came from the page, that Ana was asked for, and carries the note');
select test.eq(
  (select staff_requested from appointments
    where business_id = :'SALON' and starts_at = test.la(7, '14:00') and staff_id = :'BEN'), false,
  'booking: says when the customer would have taken anyone');
select test.eq(
  (select array_agg(distinct actor::text) from appointment_events e
     join appointments a on a.id = e.appointment_id where a.business_id = :'SALON'),
  array['customer'], 'history: online bookings are recorded as the customer''s doing');

-- ── The link ─────────────────────────────────────────────────────────────

select test.eq(
  (select count(*) from private.booking_links l
    where encode(l.token_hash, 'escape') like '%first%'), 0::bigint,
  'link: only a hash is stored');

set role anon;
select test.raises($$select * from private.booking_links$$, '42501',
  'link: the stored hashes are out of reach');
select test.eq(get_booking(test.token('first')) -> 'service' ->> 'name', 'Cut',
  'link: opens the booking it was made with');
select test.ok(get_booking(test.token('wrong')) is null, 'link: any other opens nothing');
select test.ok(get_booking('') is null, 'link: an empty one opens nothing');
select test.eq(
  (select array_agg(k order by k) from jsonb_object_keys(get_booking(test.token('first'))) k),
  array['can_change', 'cancellation', 'change_deadline', 'contact_name', 'ends_at',
        'price_cents', 'salon', 'service', 'staff', 'staff_requested', 'starts_at', 'status'],
  'link: reveals exactly these fields and nothing added since');

-- ═════════════════════════════════════════════════════════════════════════
-- Moving it
-- ═════════════════════════════════════════════════════════════════════════

select test.eq(
  (reschedule_booking(test.token('first'), test.la(7, '10:30'), :'ANA') ->> 'starts_at')::timestamptz,
  test.la(7, '10:30'), 'move: half an hour later, over its own old time');
select test.raises_message(
  format($$select reschedule_booking(test.token('first'), test.la(7, '14:00'), %L)$$, :'ANA'),
  'slot_unavailable', 'move: not onto somebody else''s appointment');
select test.eq(
  (get_booking(test.token('first')) ->> 'starts_at')::timestamptz, test.la(7, '10:30'),
  'move: a refused move leaves the booking where it was');
select test.eq(
  reschedule_booking(test.token('first'), test.la(8, '18:00'), null) -> 'staff' ->> 'name', 'Ben',
  'move: to whoever is free, when the customer does not mind');
select test.raises_message(
  $$select reschedule_booking(test.token('wrong'), test.la(8, '10:00'), null)$$,
  'booking_not_found', 'move: needs the link');
select test.raises_message(
  $$select reschedule_booking(test.token('first'), test.la(20, '13:00'), null)$$,
  'slot_unavailable', 'move: closed days are closed for moves too');

-- "Anyone" is no reason to change who it is.
select test.book_online('stay', test.la(17, '13:00'), staff => :'ANA', email => 'stay@example.com') is not null as ok \gset
select test.eq(
  reschedule_booking(test.token('stay'), test.la(17, '14:00'), null) -> 'staff' ->> 'name', 'Ana',
  'move: whoever has it keeps it if they can');

-- Every move writes to the salon's records and to the customer.
select count(reschedule_booking(test.token('stay'), test.la(17, '14:00') + n * interval '30 minutes', null))
  from generate_series(1, 3) n;
reset role;
update appointments set starts_at = test.la(17, '13:00'), ends_at = test.la(17, '14:00')
 where contact_name = 'Nora New' and starts_at = test.la(17, '15:30');
set role anon;
select test.eq(
  (reschedule_booking(test.token('stay'), test.la(17, '15:00'), null) ->> 'starts_at')::timestamptz,
  test.la(17, '15:00'), 'move: five times a day, and the salon''s own moves don''t count');
select test.raises_message(
  $$select reschedule_booking(test.token('stay'), test.la(17, '14:00'), null)$$,
  'too_many_changes', 'move: but not a sixth time');
reset role;
update appointment_events set created_at = created_at - interval '1 day';
set role anon;
select test.accepts(
  $$select reschedule_booking(test.token('stay'), test.la(17, '14:00'), null)$$, 'move: before the next day');

-- The schedule for a move treats the booking's own time as free.
select test.book_online('solo', test.la(12, '10:00'), staff => :'ANA', email => 'solo@example.com') is not null as ok \gset
select test.eq(
  (select jsonb_array_length(s -> 'busy') from jsonb_array_elements(
     get_booking_schedule('public-salon', :'CUT', test.la(12, '00:00')::date, 1) -> 'staff') s
   where s ->> 'id' = :'ANA'), 1, 'move: others see the time as taken');
select test.eq(
  (select jsonb_array_length(s -> 'busy') from jsonb_array_elements(
     get_booking_schedule('public-salon', :'CUT', test.la(12, '00:00')::date, 1, test.token('solo')) -> 'staff') s
   where s ->> 'id' = :'ANA'), 0, 'move: the person moving it does not');
select test.ok(
  get_booking_schedule('public-salon', :'COLOR', test.la(12, '00:00')::date, 1, test.token('solo')) is null,
  'move: the link is no use with another service');
select test.ok(
  get_booking_schedule('other-salon', :'CUT', test.la(12, '00:00')::date, 1, test.token('solo')) is null,
  'move: or at another salon');

-- ═════════════════════════════════════════════════════════════════════════
-- Cancelling it
-- ═════════════════════════════════════════════════════════════════════════

select test.eq(cancel_booking(test.token('solo')) ->> 'status', 'cancelled', 'cancel: works from the link');
select test.eq(cancel_booking(test.token('solo')) ->> 'status', 'cancelled', 'cancel: twice is still cancelled');
select test.eq(
  test.book_online('reuse', test.la(12, '10:00'), staff => :'ANA', email => 'solo@example.com') ->> 'status',
  'confirmed', 'cancel: the time is free for someone else');
select test.raises_message(
  format($$select reschedule_booking(test.token('solo'), test.la(13, '10:00'), %L)$$, :'ANA'),
  'not_changeable', 'cancel: a cancelled booking cannot be moved back to life');
select test.raises_message($$select cancel_booking(test.token('wrong'))$$,
  'booking_not_found', 'cancel: needs the link');

-- ── Too late ─────────────────────────────────────────────────────────────
-- Twelve hours away at a salon that wants a day's notice of changes.

reset role;
insert into appointments (id, business_id, customer_id, staff_id, service_id, starts_at, ends_at, status, source, contact_name)
values ('40000000-0000-4000-8000-0000000000f1', :'SALON', :'NADIA', :'ANA', :'CUT',
        now() + interval '12 hours', now() + interval '13 hours', 'confirmed', 'online', 'Nadia');
insert into private.booking_links (token_hash, appointment_id)
values (sha256(convert_to(test.token('late'), 'UTF8')), '40000000-0000-4000-8000-0000000000f1');
set role anon;

select test.eq((get_booking(test.token('late')) ->> 'can_change')::boolean, false,
  'deadline: the booking says it can no longer be changed online');
select test.raises_message($$select cancel_booking(test.token('late'))$$,
  'too_late', 'deadline: cancelling is refused');
select test.raises_message($$select reschedule_booking(test.token('late'), test.la(10, '13:00'), null)$$,
  'too_late', 'deadline: moving is refused');

-- The salon hasn't agreed to a request, so nobody is let down.
reset role;
insert into appointments (id, business_id, customer_id, staff_id, service_id, starts_at, ends_at, status, source, contact_name)
values ('40000000-0000-4000-8000-0000000000f3', :'SALON', :'NADIA', :'BEN', :'CUT',
        now() + interval '12 hours', now() + interval '13 hours', 'pending', 'online', 'Nadia');
insert into private.booking_links (token_hash, appointment_id)
values (sha256(convert_to(test.token('unanswered'), 'UTF8')), '40000000-0000-4000-8000-0000000000f3');
set role anon;
select test.eq(cancel_booking(test.token('unanswered')) ->> 'status', 'cancelled',
  'deadline: a request that hasn''t been answered can still be taken back');

reset role;
update appointments set status = 'completed' where id = '40000000-0000-4000-8000-0000000000f1';
set role anon;
select test.raises_message($$select cancel_booking(test.token('late'))$$,
  'not_changeable', 'deadline: a finished appointment cannot be cancelled');

reset role;
update private.booking_links set appointment_id = appointment_id where false;
insert into appointments (id, business_id, customer_id, staff_id, service_id, starts_at, ends_at, status, source)
values ('40000000-0000-4000-8000-0000000000f2', :'SALON', :'NADIA', :'ANA', :'CUT',
        now() - interval '40 days', now() - interval '40 days' + interval '1 hour', 'completed', 'online');
insert into private.booking_links (token_hash, appointment_id)
values (sha256(convert_to(test.token('old'), 'UTF8')), '40000000-0000-4000-8000-0000000000f2');
set role anon;
select test.ok(get_booking(test.token('old')) is null, 'link: stops working a month after the visit');
select test.raises_message($$select test.book_online('old', test.la(7, '13:00'))$$,
  'invalid_link', 'link: and says nothing more when booking with it either');

-- ═════════════════════════════════════════════════════════════════════════
-- Salons that answer each request themselves
-- ═════════════════════════════════════════════════════════════════════════

reset role;
update businesses set booking_auto_confirm = false where id = :'SALON';
set role anon;

select test.eq(
  test.book_online('ask', test.la(14, '10:00'), staff => :'ANA', email => 'ask@example.com') ->> 'status',
  'pending', 'approval: a booking arrives as a request');
select test.raises_message(
  format($$select test.book_online('ask2', test.la(14, '10:00'), staff => %L)$$, :'ANA'),
  'slot_unavailable', 'approval: a request holds its time');
select test.eq(
  reschedule_booking(test.token('reuse'), test.la(13, '10:00'), :'ANA') ->> 'status',
  'pending', 'approval: moving a confirmed booking asks again');
select test.eq(cancel_booking(test.token('ask')) ->> 'status', 'cancelled',
  'approval: a request can be withdrawn');

-- Being told no is other news than having cancelled, and reads differently.
select test.eq(get_booking(test.token('ask')) ->> 'cancellation', 'customer',
  'cancelled: by whoever had the link');
select test.ok(get_booking(test.token('reuse')) ->> 'cancellation' is null,
  'cancelled: by nobody, as long as it is on');
reset role;
update appointments set status = 'cancelled'
 where id = private.booking_for_link(test.token('reuse'));
set role anon;
select test.eq(get_booking(test.token('reuse')) ->> 'cancellation', 'declined',
  'cancelled: a request that the salon said no to');
reset role;
update appointments set status = 'confirmed'
 where id = private.booking_for_link(test.token('reuse'));
update appointments set status = 'cancelled'
 where id = private.booking_for_link(test.token('reuse'));
set role anon;
select test.eq(get_booking(test.token('reuse')) ->> 'cancellation', 'salon',
  'cancelled: by the salon, after it had said yes');

-- ═════════════════════════════════════════════════════════════════════════
-- Abuse
-- ═════════════════════════════════════════════════════════════════════════

reset role;
update businesses set booking_auto_confirm = true where id = :'SALON';
set role anon;
select count(test.book_online('flood' || n, test.la(20 + n, '15:00'), email => 'flood@example.com'))
  from generate_series(1, 5) n;
select test.raises_message(
  $$select test.book_online('flood6', test.la(30, '15:00'), email => 'Flood@example.com')$$,
  'too_many_bookings', 'limit: one address cannot fill the calendar');

-- Many addresses can't either, or not faster than the salon would notice.
reset role;
insert into customers (id, business_id, name)
  values ('40000000-0000-4000-8000-0000000000c4', '40000000-0000-4000-8000-0000000000b4', 'Crowd');
insert into appointments (business_id, customer_id, staff_id, service_id, starts_at, ends_at, status, source)
select business_id, '40000000-0000-4000-8000-0000000000c4', staff_id, service_id,
       now() + interval '20 days', now() + interval '20 days 1 hour', 'cancelled', 'online'
  from staff_services, generate_series(1, 60) where business_id = '40000000-0000-4000-8000-0000000000b4';
set role anon;
create function pg_temp.at_night(token text) returns jsonb language sql as $$
  select test.book_online(token, date_trunc('hour', now()) + interval '30 hours',
    slug => 'all-night', service => '40000000-0000-4000-8000-0000000000e7')
$$;
select test.raises_message($$select pg_temp.at_night('n1')$$,
  'too_many_bookings', 'limit: a salon takes only so many an hour');
reset role;
update appointments set created_at = now() - interval '61 minutes'
 where business_id = '40000000-0000-4000-8000-0000000000b4';
set role anon;
select test.eq(pg_temp.at_night('n2') ->> 'status', 'confirmed', 'limit: and more in the next');

-- ═════════════════════════════════════════════════════════════════════════
-- Pausing, previewing, and an owner on their own page
-- ═════════════════════════════════════════════════════════════════════════

reset role;
update businesses set online_booking_enabled = false where id = :'SALON';
set role anon;
select test.ok(get_booking(test.token('first')) is not null,
  'paused: customers can still open a booking they have');
select test.raises_message(
  format($$select reschedule_booking(test.token('first'), test.la(8, '10:00'), %L)$$, :'ANA'),
  'booking_closed', 'paused: moving is refused');
select test.eq(cancel_booking(test.token('first')) ->> 'status', 'cancelled',
  'paused: cancelling still works');

reset role;
set role authenticated;
select test.sign_in(:'OWNER_P');
select test.eq((get_booking_page('paused-salon') ->> 'accepting_bookings')::boolean, false,
  'preview: an owner can look at their page before switching it on');
select test.ok(get_booking_schedule('paused-salon', :'CUT_P', test.la(7, '00:00')::date, 7) is not null,
  'preview: with the times on it');
select test.raises_message(
  $$select test.book_online('own', test.la(7, '15:00'), slug => 'paused-salon')$$,
  'booking_closed', 'preview: but not book on it');
select test.ok(get_booking_page('public-salon') is null,
  'preview: nobody else''s paused page');

reset role;
update businesses set online_booking_enabled = true where id = :'SALON';
set role authenticated;
select test.sign_in(:'OWNER');
select test.book_online('owner', test.la(15, '10:00'), staff => :'ANA', email => 'walkin@example.com') is not null as ok \gset
select test.eq(
  (select row(e.actor, a.source)::text from appointment_events e
     join appointments a on a.id = e.appointment_id
    where a.starts_at = test.la(15, '10:00')), '(customer,online)',
  'history: a booking through the page is a customer''s even if an owner is signed in');

reset role;
select test.sign_out();
