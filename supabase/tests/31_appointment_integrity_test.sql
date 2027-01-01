-- Double booking, recorded prices, and status rules, enforced for every
-- client rather than only for the ones that remember to check.

\set BIZ      '31000000-0000-4000-8000-0000000000b1'
\set BIZ_X    '31000000-0000-4000-8000-0000000000b2'
\set USER     '31000000-0000-4000-8000-0000000000a1'
\set USER_X   '31000000-0000-4000-8000-0000000000a2'
\set CUST     '31000000-0000-4000-8000-0000000000c1'
\set CUST_X   '31000000-0000-4000-8000-0000000000c2'
\set STAFF    '31000000-0000-4000-8000-0000000000d1'
\set STAFF_2  '31000000-0000-4000-8000-0000000000d2'
\set STAFF_X  '31000000-0000-4000-8000-0000000000d3'
\set CUT      '31000000-0000-4000-8000-0000000000e1'
\set COLOR    '31000000-0000-4000-8000-0000000000e2'
\set CUT_X    '31000000-0000-4000-8000-0000000000e3'
\set FIRST    '31000000-0000-4000-8000-0000000000f1'
\set SECOND   '31000000-0000-4000-8000-0000000000f2'
\set DOUBLE   '31000000-0000-4000-8000-0000000000f3'
\set ASKED    '31000000-0000-4000-8000-0000000000f4'

insert into auth.users (id, email) values
  (:'USER', 'owner@integrity.example'), (:'USER_X', 'owner@other.example');
insert into businesses (id, name) values (:'BIZ', 'Integrity'), (:'BIZ_X', 'Other');
insert into profiles (id, business_id, full_name) values
  (:'USER', :'BIZ', 'Owner'), (:'USER_X', :'BIZ_X', 'Other Owner');
insert into customers (id, business_id, name) values
  (:'CUST', :'BIZ', 'Ines'), (:'CUST_X', :'BIZ_X', 'Xavier');
insert into staff (id, business_id, name, role) values
  (:'STAFF', :'BIZ', 'Sam', 'stylist'), (:'STAFF_2', :'BIZ', 'Tia', 'stylist'),
  (:'STAFF_X', :'BIZ_X', 'Xena', 'stylist');
insert into services (id, business_id, name, category, duration_min, price_cents,
                      buffer_before_min, buffer_after_min) values
  (:'CUT',   :'BIZ',   'Cut',   'hair', 60, 6000, 0, 0),
  (:'COLOR', :'BIZ',   'Color', 'hair', 60, 12000, 10, 15),
  (:'CUT_X', :'BIZ_X', 'Cut X', 'hair', 60, 6000, 0, 0);

-- Books as whoever is signed in; not a security definer, so RLS applies.
create function test.book(staff uuid, service uuid, starts timestamptz, ends timestamptz, status text)
returns void language sql as $$
  insert into public.appointments (business_id, customer_id, staff_id, service_id, starts_at, ends_at, status)
  values ('31000000-0000-4000-8000-0000000000b1', '31000000-0000-4000-8000-0000000000c1',
          staff, service, starts, ends, status::public.appointment_status)
$$;

set role authenticated;
select test.sign_in(:'USER');

-- ── One person, one appointment at a time ────────────────────────────────

insert into appointments (id, business_id, customer_id, staff_id, service_id, starts_at, ends_at, status)
values (:'FIRST', :'BIZ', :'CUST', :'STAFF', :'CUT', '2026-06-01 17:00+00', '2026-06-01 18:00+00', 'confirmed');

select test.raises(
  format($$select test.book(%L, %L, '2026-06-01 17:30+00', '2026-06-01 18:30+00', 'confirmed')$$, :'STAFF', :'CUT'),
  '23P01', 'overlap: a second booking for the same person is refused');
select test.raises(
  format($$select test.book(%L, %L, '2026-06-01 16:30+00', '2026-06-01 17:30+00', 'pending')$$, :'STAFF', :'CUT'),
  '23P01', 'overlap: an unanswered request is refused just the same');
select test.raises(
  format($$select test.book(%L, %L, '2026-06-01 17:15+00', '2026-06-01 17:30+00', 'confirmed')$$, :'STAFF', :'CUT'),
  '23P01', 'overlap: a booking inside another is refused');
select test.accepts(
  format($$select test.book(%L, %L, '2026-06-01 17:30+00', '2026-06-01 18:30+00', 'confirmed')$$, :'STAFF_2', :'CUT'),
  'overlap: a colleague can work at the same time');
select test.accepts(
  format($$select test.book(%L, %L, '2026-06-01 18:00+00', '2026-06-01 19:00+00', 'confirmed')$$, :'STAFF', :'CUT'),
  'overlap: back to back is not a conflict');
select test.accepts(
  format($$select test.book(%L, %L, '2026-06-01 17:00+00', '2026-06-01 18:00+00', 'cancelled')$$, :'STAFF', :'CUT'),
  'overlap: a cancelled appointment holds nothing');

-- ── Buffers ──────────────────────────────────────────────────────────────
-- COLOR needs 10 minutes before and 15 after.

insert into appointments (id, business_id, customer_id, staff_id, service_id, starts_at, ends_at, status)
values (:'SECOND', :'BIZ', :'CUST', :'STAFF', :'COLOR', '2026-06-02 17:00+00', '2026-06-02 18:00+00', 'confirmed');
select test.eq(
  (select busy from appointments where id = :'SECOND'),
  tstzrange('2026-06-02 16:50+00', '2026-06-02 18:15+00', '[)'),
  'buffers: the staff member is held before and after the appointment');
select test.raises(
  format($$select test.book(%L, %L, '2026-06-02 18:00+00', '2026-06-02 19:00+00', 'confirmed')$$, :'STAFF', :'CUT'),
  '23P01', 'buffers: a booking inside the clean-up time is refused');
select test.accepts(
  format($$select test.book(%L, %L, '2026-06-02 18:15+00', '2026-06-02 19:15+00', 'confirmed')$$, :'STAFF', :'CUT'),
  'buffers: a booking right after the clean-up time is accepted');
update services set buffer_after_min = 0, buffer_before_min = 0 where id = :'COLOR';
select test.eq(
  (select busy from appointments where id = :'SECOND'),
  tstzrange('2026-06-02 16:50+00', '2026-06-02 18:15+00', '[)'),
  'buffers: editing the service does not move bookings already made');

-- A client can't shrink the time an appointment occupies.
update appointments set busy = 'empty' where id = :'SECOND';
select test.eq(
  (select busy from appointments where id = :'SECOND'),
  tstzrange('2026-06-02 16:50+00', '2026-06-02 18:15+00', '[)'),
  'buffers: the occupied time is derived, whatever a client sends');

-- ── Booking over someone on purpose ──────────────────────────────────────

insert into appointments (id, business_id, customer_id, staff_id, service_id, starts_at, ends_at, status, overlap_allowed)
values (:'DOUBLE', :'BIZ', :'CUST', :'STAFF', :'CUT', '2026-06-01 17:30+00', '2026-06-01 18:30+00', 'confirmed', true);
select test.eq((select count(*) from appointments where id = :'DOUBLE'), 1::bigint,
  'double booking: the salon can choose to');

insert into appointments (business_id, customer_id, staff_id, service_id, starts_at, ends_at, status, overlap_allowed)
values (:'BIZ', :'CUST', :'STAFF_2', :'CUT', '2026-06-03 17:00+00', '2026-06-03 18:00+00', 'confirmed', true);
select test.raises(
  format($$select test.book(%L, %L, '2026-06-03 17:30+00', '2026-06-03 18:30+00', 'confirmed')$$, :'STAFF_2', :'CUT'),
  '23P01', 'double booking: the deliberate one still holds its time against everyone else');

-- The salon books over a request it means to turn down, then thinks better
-- of it. The request has held its time all along, so saying yes takes nothing.
insert into appointments (id, business_id, customer_id, staff_id, service_id, starts_at, ends_at, status)
values (:'ASKED', :'BIZ', :'CUST', :'STAFF', :'CUT', '2026-06-08 17:00+00', '2026-06-08 18:00+00', 'pending');
insert into appointments (business_id, customer_id, staff_id, service_id, starts_at, ends_at, status, overlap_allowed)
values (:'BIZ', :'CUST', :'STAFF', :'CUT', '2026-06-08 17:30+00', '2026-06-08 18:30+00', 'confirmed', true);
select test.accepts(
  format($$update appointments set status = 'confirmed' where id = %L$$, :'ASKED'),
  'double booking: a request it was booked over can still be accepted');
update appointments set status = 'cancelled' where id = :'ASKED';
select test.raises(
  format($$update appointments set status = 'confirmed' where id = %L$$, :'ASKED'),
  '23P01', 'double booking: but not taken back once it had been let go');

-- ── Moving ───────────────────────────────────────────────────────────────

select test.raises(
  format($$update appointments set starts_at = '2026-06-01 18:30+00', ends_at = '2026-06-01 19:30+00' where id = %L$$, :'FIRST'),
  '23P01', 'move: onto another appointment is refused');
select test.raises(
  format($$update appointments set staff_id = %L where id = %L$$, :'STAFF_2', :'FIRST'),
  '23P01', 'move: onto a colleague who is busy is refused');
select test.eq(test.affected(
  format($$update appointments set starts_at = '2026-06-01 16:45+00', ends_at = '2026-06-01 17:45+00', overlap_allowed = true where id = %L$$, :'FIRST')),
  1::bigint, 'move: within its own old time is fine');

-- ── Prices are recorded, not looked up ───────────────────────────────────

select test.eq((select price_cents from appointments where id = :'FIRST'), 6000,
  'price: recorded when booked');
update services set price_cents = 9000 where id = :'CUT';
select test.eq((select price_cents from appointments where id = :'FIRST'), 6000,
  'price: a price change does not rewrite existing bookings');
update appointments set service_id = :'COLOR' where id = :'FIRST';
select test.eq((select price_cents from appointments where id = :'FIRST'), 12000,
  'price: changing the service re-quotes the booking');

-- ── Status rules ─────────────────────────────────────────────────────────

update appointments set status = 'completed' where id = :'FIRST';
select test.raises(
  format($$update appointments set status = 'cancelled' where id = %L$$, :'FIRST'),
  '23514', 'status: a completed appointment cannot be cancelled');
select test.raises(
  format($$update appointments set status = 'pending' where id = %L$$, :'FIRST'),
  '23514', 'status: a completed appointment cannot go back to a request');
select test.eq(test.affected(
  format($$update appointments set status = 'confirmed' where id = %L$$, :'FIRST')),
  1::bigint, 'status: a mistake can be undone by reopening');
select test.raises(
  format($$update appointments set status = 'pending' where id = %L$$, :'FIRST'),
  '23514', 'status: a confirmed appointment does not become a request by itself');

-- Reopening takes the time back, so it has to be free.
update appointments set status = 'cancelled' where id = :'SECOND';
select test.accepts(
  format($$select test.book(%L, %L, '2026-06-02 16:00+00', '2026-06-02 17:00+00', 'confirmed')$$, :'STAFF', :'CUT'),
  'status: cancelling releases the time');
select test.raises(
  format($$update appointments set status = 'confirmed' where id = %L$$, :'SECOND'),
  '23P01', 'status: reopening is refused once the time has been given away');

-- ── History can't be deleted along with the person who did the work ──────

select test.raises(
  format('delete from staff where id = %L', :'STAFF'), '23503',
  'staff: someone with appointments cannot be deleted');
select test.eq(test.affected(
  format('update staff set is_active = false where id = %L', :'STAFF')),
  1::bigint, 'staff: they can be marked as no longer working here');

-- ── What a refusal says about another salon ──────────────────────────────

select test.sign_in(:'USER_X');
insert into appointments (business_id, customer_id, staff_id, service_id, starts_at, ends_at, status)
values (:'BIZ_X', :'CUST_X', :'STAFF_X', :'CUT_X', '2026-06-04 17:00+00', '2026-06-04 18:00+00', 'confirmed');
select test.sign_in(:'USER');
select test.raises(
  format($$select test.book(%L, %L, '2026-06-04 17:00+00', '2026-06-04 18:00+00', 'confirmed')$$, :'STAFF_X', :'CUT'),
  '23503', 'isolation: probing another salon''s busy time gets the same answer…');
select test.raises(
  format($$select test.book(%L, %L, '2026-06-05 17:00+00', '2026-06-05 18:00+00', 'confirmed')$$, :'STAFF_X', :'CUT'),
  '23503', 'isolation: …as probing a free one');

-- ── Customer statistics ──────────────────────────────────────────────────

update appointments set status = 'no-show' where id = :'DOUBLE';
select test.eq(
  (select no_shows from customer_stats where customer_id = :'CUST'), 1::bigint,
  'stats: no-shows are counted');

insert into customers (business_id, name) values (:'BIZ', 'New Here') returning id as new_here \gset
insert into appointments (business_id, customer_id, staff_id, service_id, starts_at, ends_at, status)
select :'BIZ', :'new_here', :'STAFF', :'CUT', starts, starts + interval '1 hour', became
from (values
  (timestamptz '2026-05-04 17:00+00', 'no-show'::appointment_status),
  ('2026-05-05 17:00+00', 'cancelled'),
  ('2026-05-07 17:00+00', 'pending'),
  ('2026-05-06 17:00+00', 'confirmed')
) as visits (starts, became);
select test.eq(
  (select first_visit from customer_stats where customer_id = :'new_here'),
  timestamptz '2026-05-06 17:00+00',
  'stats: the first visit is the earliest that took place, or still can');

reset role;
select test.sign_out();
