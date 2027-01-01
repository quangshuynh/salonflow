-- Every change to an appointment leaves a record the salon can read and
-- nobody can edit.

\set BIZ      '32000000-0000-4000-8000-0000000000b1'
\set BIZ_X    '32000000-0000-4000-8000-0000000000b2'
\set USER     '32000000-0000-4000-8000-0000000000a1'
\set USER_X   '32000000-0000-4000-8000-0000000000a2'
\set CUST     '32000000-0000-4000-8000-0000000000c1'
\set STAFF    '32000000-0000-4000-8000-0000000000d1'
\set STAFF_2  '32000000-0000-4000-8000-0000000000d2'
\set SVC      '32000000-0000-4000-8000-0000000000e1'
\set APT      '32000000-0000-4000-8000-0000000000f1'

insert into auth.users (id, email) values
  (:'USER', 'owner@history.example'), (:'USER_X', 'owner@nosy.example');
insert into businesses (id, name) values (:'BIZ', 'History'), (:'BIZ_X', 'Nosy');
insert into profiles (id, business_id, full_name) values
  (:'USER', :'BIZ', 'Owner'), (:'USER_X', :'BIZ_X', 'Nosy Owner');
insert into customers (id, business_id, name) values (:'CUST', :'BIZ', 'Hana');
insert into staff (id, business_id, name, role) values
  (:'STAFF', :'BIZ', 'Sam', 'stylist'), (:'STAFF_2', :'BIZ', 'Tia', 'stylist');
insert into services (id, business_id, name, category, duration_min, price_cents) values
  (:'SVC', :'BIZ', 'Cut', 'hair', 60, 6000);

set role authenticated;
select test.sign_in(:'USER');

insert into appointments (id, business_id, customer_id, staff_id, service_id, starts_at, ends_at, status)
values (:'APT', :'BIZ', :'CUST', :'STAFF', :'SVC', '2026-06-01 17:00+00', '2026-06-01 18:00+00', 'pending');

select test.eq(
  (select row(kind, actor, actor_id, to_status, to_starts_at)::text
     from appointment_events where appointment_id = :'APT'),
  row('booked', 'staff', :'USER'::uuid, 'pending', '2026-06-01 17:00+00'::timestamptz)::text,
  'history: a booking records who made it, for when, and as what');

update appointments set status = 'confirmed' where id = :'APT';
select test.eq(
  (select row(from_status, to_status)::text from appointment_events
    where appointment_id = :'APT' and kind = 'status'),
  row('pending', 'confirmed')::text, 'history: a status change records both sides');

update appointments
   set starts_at = '2026-06-01 19:00+00', ends_at = '2026-06-01 20:00+00', staff_id = :'STAFF_2'
 where id = :'APT';
select test.eq(
  (select row(from_starts_at, to_starts_at, from_staff_id, to_staff_id)::text
     from appointment_events where appointment_id = :'APT' and kind = 'moved'),
  row('2026-06-01 17:00+00'::timestamptz, '2026-06-01 19:00+00'::timestamptz,
      :'STAFF'::uuid, :'STAFF_2'::uuid)::text,
  'history: a move records the old and new time and person');

update appointments set staff_note = 'Prefers the window seat' where id = :'APT';
select test.eq(
  (select count(*) from appointment_events where appointment_id = :'APT'), 3::bigint,
  'history: an edit that changes neither time nor status adds nothing');

-- ── It can't be rewritten ────────────────────────────────────────────────

select test.raises(
  format($$insert into appointment_events (business_id, appointment_id, kind, actor)
           values (%L, %L, 'status', 'customer')$$, :'BIZ', :'APT'),
  '42501', 'history: the salon cannot add entries by hand');
select test.raises(
  $$update appointment_events set actor = 'customer'$$, '42501',
  'history: entries cannot be edited');
select test.raises($$delete from appointment_events$$, '42501',
  'history: entries cannot be removed');

-- ── Who can read it ──────────────────────────────────────────────────────

select test.sign_in(:'USER_X');
select test.eq((select count(*) from appointment_events), 0::bigint,
  'isolation: another salon reads none of it');

reset role;
select test.sign_out();
set role anon;
select test.raises($$select count(*) from appointment_events$$, '42501',
  'anon: has no access to appointment history');
reset role;

-- ── It goes when the appointment goes ────────────────────────────────────

set role authenticated;
select test.sign_in(:'USER');
delete from customers where id = :'CUST';
select test.eq((select count(*) from appointment_events), 0::bigint,
  'history: deleting a customer leaves none of their history behind');

reset role;
select test.sign_out();
