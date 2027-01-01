-- Email to customers: which message each change to a booking calls for, and
-- how whatever does the sending gets hold of them.
--
-- The rules under test: people hear about bookings they made online and
-- nothing else, one message replaces another that hadn't gone out yet, and
-- only the sending process can see or settle the queue as a whole.

\set SALON   '60000000-0000-4000-8000-0000000000b1'
\set OTHER   '60000000-0000-4000-8000-0000000000b2'
\set OWNER   '60000000-0000-4000-8000-0000000000a1'
\set OWNER_O '60000000-0000-4000-8000-0000000000a2'
\set ANA     '60000000-0000-4000-8000-0000000000d1'
\set BEN     '60000000-0000-4000-8000-0000000000d2'
\set OTTO    '60000000-0000-4000-8000-0000000000d3'
\set CUT     '60000000-0000-4000-8000-0000000000e1'
\set CUT_O   '60000000-0000-4000-8000-0000000000e2'

insert into auth.users (id, email) values
  (:'OWNER', 'owner@mail.example'), (:'OWNER_O', 'owner@other-mail.example');
insert into businesses
  (id, name, slug, timezone, online_booking_enabled, booking_auto_confirm,
   booking_interval_min, booking_min_notice_min, booking_change_notice_min)
values
  -- On the same clock as the servers are, all year.
  (:'SALON', 'Mail Salon', 'mail-salon', 'Atlantic/Reykjavik', true, false, 30, 0, 0),
  (:'OTHER', 'Other Mail', 'other-mail', 'Atlantic/Reykjavik', true, true, 30, 0, 0);
insert into profiles (id, business_id, full_name) values
  (:'OWNER', :'SALON', 'Owner'), (:'OWNER_O', :'OTHER', 'Other');
insert into staff (id, business_id, name, role) values
  (:'ANA', :'SALON', 'Ana', 'stylist'), (:'BEN', :'SALON', 'Ben', 'stylist'),
  (:'OTTO', :'OTHER', 'Otto', 'stylist');
insert into services (id, business_id, name, category, duration_min, price_cents) values
  (:'CUT', :'SALON', 'Cut', 'hair', 60, 6000), (:'CUT_O', :'OTHER', 'Cut', 'hair', 60, 6000);
insert into staff_services (business_id, staff_id, service_id) values
  (:'SALON', :'ANA', :'CUT'), (:'SALON', :'BEN', :'CUT'), (:'OTHER', :'OTTO', :'CUT_O');
insert into business_hours (business_id, weekday, starts_min, ends_min)
  select b, d, 0, 1440 from unnest(array[:'SALON', :'OTHER']::uuid[]) b, generate_series(0, 6) d;

-- Books as a stranger, so many days from now at noon, and gives the id back.
create function test.book_online(slug text, service uuid, days integer, hour integer, who text, tok text)
returns uuid language plpgsql as $$
begin
  perform create_booking(slug, service, null,
    date_trunc('day', now()) + make_interval(days => days, hours => hour),
    who, lower(who) || '@example.com', '555-0100', null, 6000, tok);
  return (select l.appointment_id from private.booking_links l
           where l.token_hash = sha256(convert_to(tok, 'UTF8')));
end
$$;
-- What is waiting to go out for one appointment, oldest first.
create function test.waiting(target uuid) returns text language sql as $$
  select string_agg(kind::text, ',' order by created_at, kind)
    from notifications where appointment_id = target and status = 'queued'
$$;

-- ── Which message ────────────────────────────────────────────────────────

select test.book_online('mail-salon', :'CUT', 5, 12, 'Rita', repeat('r', 43)) as rita \gset
select test.eq(test.waiting(:'rita'), 'requested',
  'a request the salon has to answer is acknowledged as a request');

select test.book_online('other-mail', :'CUT_O', 5, 12, 'Omar', repeat('o', 43)) as omar \gset
select test.eq(test.waiting(:'omar'), 'booked',
  'a booking that is confirmed at once is confirmed at once');

update appointments set status = 'confirmed' where id = :'rita';
select test.eq(test.waiting(:'rita'), 'confirmed',
  'the answer replaces an acknowledgement that hadn''t gone out');
select test.eq(
  (select problem from notifications where appointment_id = :'rita' and kind = 'requested'),
  'superseded', 'and what was replaced is kept, with the reason');

update appointments set staff_note = 'Likes tea' where id = :'rita';
select test.eq(test.waiting(:'rita'), 'confirmed', 'a note for the team is nobody else''s business');

update appointments
   set starts_at = starts_at + interval '1 hour', ends_at = ends_at + interval '1 hour'
 where id = :'rita';
select test.eq(test.waiting(:'rita'), 'changed', 'a new time is announced');
update appointments set staff_id = (case when staff_id = :'ANA' then :'BEN' else :'ANA' end)::uuid
 where id = :'rita';
select test.eq(test.waiting(:'rita'), 'changed', 'and so is somebody else doing it, once');

update appointments set status = 'cancelled' where id = :'rita';
select test.eq(test.waiting(:'rita'), 'cancelled', 'a cancellation is announced');
update appointments set status = 'confirmed' where id = :'rita';
select test.eq(test.waiting(:'rita'), 'confirmed', 'and so is taking it back');

select test.book_online('mail-salon', :'CUT', 6, 12, 'Dina', repeat('d', 43)) as dina \gset
update appointments set status = 'cancelled' where id = :'dina';
select test.eq(test.waiting(:'dina'), 'declined', 'a request the salon turns down is declined');

select test.book_online('mail-salon', :'CUT', 6, 14, 'Wim', repeat('w', 43)) as wim \gset
select cancel_booking(repeat('w', 43)) is not null as done \gset
select test.eq(test.waiting(:'wim'), 'cancelled',
  'one the customer takes back themselves is cancelled, not declined');

-- Moving goes back to pending here, which is two changes in one.
select test.book_online('mail-salon', :'CUT', 7, 12, 'Mona', repeat('m', 43)) as mona \gset
update appointments set status = 'confirmed' where id = :'mona';
select reschedule_booking(repeat('m', 43), date_trunc('day', now()) + interval '7 days 15 hours', null) is not null as done \gset
select test.eq((select status::text from appointments where id = :'mona'), 'pending',
  'a move the salon has to approve waits for it');
select test.eq(test.waiting(:'mona'), 'changed', 'and is announced once, as a change');

-- The salon finds another time first and says yes to that. They asked for
-- noon, so "confirmed" alone would have them there at noon.
select test.book_online('mail-salon', :'CUT', 7, 12, 'Vera', repeat('v', 43)) as vera \gset
update appointments
   set starts_at = starts_at + interval '4 hours', ends_at = ends_at + interval '4 hours'
 where id = :'vera';
update appointments set status = 'confirmed' where id = :'vera';
select test.eq(test.waiting(:'vera'), 'changed',
  'an answer never hides a new time that they haven''t heard about');
update notifications set status = 'sent' where appointment_id = :'vera' and status = 'queued';
update appointments set status = 'cancelled' where id = :'vera';
update appointments set status = 'confirmed' where id = :'vera';
select test.eq(test.waiting(:'vera'), 'confirmed', 'once they have, it is only an answer again');

-- ── Who isn't written to ─────────────────────────────────────────────────

insert into customers (id, business_id, name, email) values
  ('60000000-0000-4000-8000-0000000000c1', :'SALON', 'Walk In', 'walkin@example.com');
insert into appointments (id, business_id, customer_id, staff_id, service_id, starts_at, ends_at) values
  ('60000000-0000-4000-8000-0000000000f1', :'SALON', '60000000-0000-4000-8000-0000000000c1',
   :'ANA', :'CUT', now() + interval '9 days', now() + interval '9 days 1 hour');
update appointments set status = 'cancelled' where id = '60000000-0000-4000-8000-0000000000f1';
select test.eq(
  (select count(*) from notifications where appointment_id = '60000000-0000-4000-8000-0000000000f1'),
  0::bigint, 'nobody is written to about an appointment the salon made itself');

-- Putting the books straight afterwards.
select test.book_online('mail-salon', :'CUT', 8, 12, 'Past', repeat('p', 43)) as past \gset
update appointments set starts_at = now() - interval '2 days', ends_at = now() - interval '47 hours'
 where id = :'past';
select test.eq(test.waiting(:'past'), null, 'nothing is announced about the past');
update appointments set status = 'no-show' where id = :'past';
select test.eq(test.waiting(:'past'), null, 'nor how a visit turned out');

-- ── Who may look, and who may send ───────────────────────────────────────

set role authenticated;
select test.sign_in(:'OWNER');
select test.ok((select count(*) > 0 and bool_and(business_id = :'SALON') from notifications),
  'a salon sees what became of its own messages');
select test.raises($$update notifications set status = 'sent'$$, '42501', 'but can''t rewrite it');
select test.raises($$insert into notifications (business_id, appointment_id, kind, starts_at)
  select business_id, appointment_id, 'reminder', now() from notifications limit 1$$, '42501',
  'or have something sent');
-- Neither by calling its own appointment one that a customer made.
insert into appointments (id, business_id, customer_id, staff_id, service_id, starts_at, ends_at, source) values
  ('60000000-0000-4000-8000-0000000000f2', :'SALON', '60000000-0000-4000-8000-0000000000c1',
   :'ANA', :'CUT', now() + interval '10 days', now() + interval '10 days 1 hour', 'online');
update appointments set source = 'online', status = 'cancelled'
 where id = '60000000-0000-4000-8000-0000000000f2';
select test.eq(
  (select row(a.source, count(n.id))::text from appointments a
     left join notifications n on n.appointment_id = a.id
    where a.id = '60000000-0000-4000-8000-0000000000f2' group by a.id), '(staff,0)',
  'or claim that somebody booked online who didn''t');
update appointments set source = 'staff' where id = :'rita';
select test.eq((select source::text from appointments where id = :'rita'), 'online',
  'nor the other way round');
select test.raises($$select * from claim_notifications(5)$$, '42501',
  'a signed-in salon can''t take messages from the queue');
select test.raises($$select finish_notification(gen_random_uuid(), 'sent')$$, '42501',
  'or settle them');
set role anon;
select test.sign_out();
select test.raises('select count(*) from notifications', '42501', 'strangers see none');
select test.raises($$select * from claim_notifications(5)$$, '42501',
  'and can''t take any either');
reset role;

-- ── Taking what is due ───────────────────────────────────────────────────

set role service_role;
create temp table batch as select * from claim_notifications(3);
select test.eq((select count(*) from batch), 3::bigint, 'the sender gets as many as it asks for');
create temp table rest as select * from claim_notifications(100);
select test.eq((select count(*) from rest where id in (select id from batch)), 0::bigint,
  'and nothing twice');
insert into batch select * from rest;
select test.eq(
  (select count(*) from batch b join notifications n using (id)
    where n.status <> 'sending' or n.attempts <> 1), 0::bigint,
  'what is taken is marked as being sent');

select test.eq((select array_agg(distinct email order by email) from batch
                 where appointment_id in (:'rita', :'omar')),
  array['omar@example.com', 'rita@example.com'], 'each comes with the address to send it to');
select test.eq((select details #>> '{salon,name}' from batch where appointment_id = :'rita'),
  'Mail Salon', 'and with what the message has to say');

-- The link in an email is made when it is sent. The database keeps a hash,
-- so nothing stored can open a booking.
select token as mailed from batch where appointment_id = :'rita' \gset
reset role;
select test.eq(get_booking(:'mailed') ->> 'contact_name', 'Rita', 'the link in it opens the booking');
select test.eq(get_booking(repeat('r', 43)) ->> 'contact_name', 'Rita',
  'the one from the confirmation page still does too');
select test.eq(
  (select count(*) from private.booking_links where token_hash = convert_to(:'mailed', 'UTF8')),
  0::bigint, 'and isn''t stored as it is');

-- ── What became of them ──────────────────────────────────────────────────

set role service_role;
select id as rita_mail from batch where appointment_id = :'rita' \gset
select id as omar_mail from batch where appointment_id = :'omar' \gset
select id as mona_mail from batch where appointment_id = :'mona' \gset

select finish_notification(:'rita_mail', 'sent', 'acme', 'ref-1');
select test.eq((select row(status, provider, provider_ref, finished_at is not null)::text
                  from notifications where id = :'rita_mail'),
  '(sent,acme,ref-1,t)', 'a sent message says who took it');
select finish_notification(:'omar_mail', 'simulated', 'preview');
select test.eq((select status::text from notifications where id = :'omar_mail'), 'simulated',
  'one that went nowhere is never called sent');

select finish_notification(:'mona_mail', 'retry', 'acme', null, 'unreachable');
select test.eq((select row(status, problem, due_at > now())::text from notifications where id = :'mona_mail'),
  '(queued,unreachable,t)', 'one that couldn''t go out is tried again later');
select test.eq((select count(*) from claim_notifications(100)), 0::bigint, 'not straight away');
update notifications set due_at = now(), attempts = 30 where id = :'mona_mail';
select test.eq((select count(*) from claim_notifications(100)), 1::bigint, 'but when it is due again');
select finish_notification(:'mona_mail', 'retry', 'acme', null, 'unreachable');
select test.eq((select row(status, due_at between now() + interval '59 minutes' and now() + interval '1 hour')::text
                  from notifications where id = :'mona_mail'), '(queued,t)',
  'and as often as it takes, once an hour in the end');
update notifications set due_at = now(), created_at = created_at - interval '3 days'
 where appointment_id = :'mona';
select test.eq((select count(*) from claim_notifications(100)), 0::bigint, 'until it is too late');
select test.eq((select row(status, problem, finished_at is not null)::text
                  from notifications where id = :'mona_mail'), '(failed,unreachable,t)',
  'when it has failed, for the reason it kept failing');
select test.raises_message(format('select finish_notification(%L, ''sent'')', :'rita_mail'),
  'not_claimed', 'a message that is settled stays settled');

-- A sender that died halfway.
reset role;
select test.book_online('other-mail', :'CUT_O', 12, 12, 'Lost', repeat('l', 43)) as lost \gset
set role service_role;
select test.eq((select count(*) from claim_notifications(100)), 1::bigint, 'one is taken');
select test.eq((select count(*) from claim_notifications(100)), 0::bigint, 'and left alone');
update notifications set claimed_at = now() - interval '20 minutes' where appointment_id = :'lost';
select test.eq((select count(*) from claim_notifications(100)), 1::bigint,
  'until whoever took it has clearly gone, and somebody else may');
-- It may have gone out each time, so this can't go on for days.
update notifications set attempts = 20, claimed_at = now() - interval '20 minutes' where appointment_id = :'lost';
select test.eq((select count(*) from claim_notifications(100)), 1::bigint,
  'however often it had been tried before');
create function pg_temp.lose_it(target uuid) returns bigint language plpgsql as $$
begin
  update public.notifications set claimed_at = now() - interval '20 minutes' where appointment_id = target;
  return (select count(*) from public.claim_notifications(100));
end
$$;
select test.eq(pg_temp.lose_it(:'lost') + pg_temp.lose_it(:'lost'), 2::bigint, 'and again');
select test.eq(pg_temp.lose_it(:'lost'), 0::bigint, 'but not a fifth time in a row');
select test.eq((select row(status, problem, finished_at is not null)::text
                  from notifications where appointment_id = :'lost'), '(failed,abandoned,t)',
  'because something is wrong with that one');
reset role;

-- Nothing useful left to say.
select test.book_online('other-mail', :'CUT_O', 13, 12, 'Late', repeat('t', 43)) as late \gset
update notifications set starts_at = now() - interval '1 minute' where appointment_id = :'late';
set role service_role;
select test.eq((select count(*) from claim_notifications(100)), 0::bigint,
  'a message that waited until after the visit isn''t sent');
select test.eq((select row(status, problem)::text from notifications where appointment_id = :'late'),
  '(skipped,too_late)', 'and says why');
reset role;

-- Whoever starts sending for the first time doesn't send weeks of old news.
select test.book_online('other-mail', :'CUT_O', 15, 12, 'Stale', repeat('e', 43)) as stale \gset
update notifications set created_at = now() - interval '3 days' where appointment_id = :'stale';
set role service_role;
select test.eq((select count(*) from claim_notifications(100)), 0::bigint,
  'a message that waited for days isn''t sent either');
reset role;

-- Overtaken while it was on its way out.
select test.book_online('other-mail', :'CUT_O', 16, 12, 'Fast', repeat('f', 43)) as fast \gset
set role service_role;
create temp table overtaken as select * from claim_notifications(100);
reset role;
update appointments set status = 'cancelled' where id = :'fast';
set role service_role;
select finish_notification(id, 'retry', 'acme', null, 'unreachable') from overtaken;
reset role;
update notifications set due_at = now() where appointment_id = :'fast';
set role service_role;
select test.eq((select string_agg(kind::text, ',') from claim_notifications(100)), 'cancelled',
  'a retry never says what is no longer true');
reset role;
select test.eq((select row(status, problem)::text from notifications
                 where appointment_id = :'fast' and kind = 'booked'),
  '(skipped,superseded)', 'it gives way to the newer message');

-- Nobody to send it to.
select test.book_online('other-mail', :'CUT_O', 14, 12, 'Anon', repeat('a', 43)) as anon_ \gset
update customers set email = null where email = 'anon@example.com';
set role service_role;
select test.eq((select count(*) from claim_notifications(100)), 0::bigint,
  'a customer whose address has been removed is left alone');
select test.eq((select row(status, problem)::text from notifications where appointment_id = :'anon_'),
  '(skipped,no_address)', 'and that is why');
reset role;

-- However it came about: somebody else's address in the booking form, or a
-- salon that keeps moving what they booked.
select test.book_online('other-mail', :'CUT_O', 14, 15, 'Mia', repeat('i', 43)) as mia \gset
insert into notifications (business_id, appointment_id, kind, starts_at, status, claimed_at)
  select :'OTHER', :'mia', 'changed', now() + interval '14 days', 'sent', now() - interval '23 hours'
    from generate_series(1, 20);
select test.book_online('other-mail', :'CUT_O', 14, 17, 'Noa', repeat('h', 43)) as noa \gset
-- "Superseded" would be reason enough, so this has to be the newest.
update notifications set created_at = clock_timestamp() where appointment_id = :'mia' and status = 'queued';
set role service_role;
select test.eq((select string_agg(email, ',') from claim_notifications(100)), 'noa@example.com',
  'nobody is written to more than twenty times a day');
select test.eq((select problem from notifications where appointment_id = :'mia' and status = 'skipped'),
  'too_many', 'and that is why');
reset role;
update notifications set claimed_at = now() - interval '25 hours' where appointment_id = :'mia';
update notifications set status = 'queued', finished_at = null, claimed_at = null
 where appointment_id = :'mia' and problem = 'too_many';
set role service_role;
select test.eq((select string_agg(email, ',') from claim_notifications(100)), 'mia@example.com',
  'the next day they are');
reset role;

-- The first time anything is sent after a year without.
insert into notifications (business_id, appointment_id, kind, starts_at, created_at, due_at)
  select :'OTHER', :'mia', 'changed', now() - interval '1 day', now() - interval '9 days', now() - interval '9 days'
    from generate_series(1, 1200);
set role service_role;
select test.eq((select count(*) from claim_notifications(100)), 0::bigint, 'old news isn''t sent');
select test.eq((select count(*) from notifications where appointment_id = :'mia' and status = 'queued'), 200::bigint,
  'and is cleared away a thousand at a time, which never takes long');
select test.eq((select count(*) from claim_notifications(100)), 0::bigint, 'until none is left');
select test.eq((select count(*) from notifications where appointment_id = :'mia' and status = 'queued'), 0::bigint,
  'at the next go');
reset role;

-- ── Reminders ────────────────────────────────────────────────────────────
-- Worked out when messages are collected, so moving an appointment or
-- changing how early reminders go out needs nothing put right.

select test.eq((select reminder_lead_min from businesses where id = :'OTHER'), 1440,
  'a day ahead, unless the salon says otherwise');
update notifications set status = 'sent' where status in ('queued', 'sending');

select test.book_online('other-mail', :'CUT_O', 20, 12, 'Nell', repeat('n', 43)) as nell \gset
update notifications set status = 'sent' where appointment_id = :'nell';
set role service_role;
select test.eq((select count(*) from claim_notifications(100)), 0::bigint, 'nothing three weeks early');
reset role;

-- Bookings age by moving everything about them into the past.
create function test.starts_in(target uuid, ahead interval, booked_ago interval)
returns void language plpgsql as $$
begin
  update appointments set starts_at = now() + ahead, ends_at = now() + ahead + interval '1 hour'
   where id = target;
  update appointment_events set created_at = now() - booked_ago where appointment_id = target;
  update notifications set status = 'sent' where appointment_id = target and status = 'queued';
end
$$;
select test.starts_in(:'nell', interval '23 hours', interval '5 days');
set role service_role;
create temp table reminders as select * from claim_notifications(100);
select test.eq((select string_agg(kind::text, ',') from reminders), 'reminder',
  'somebody who booked days ago is reminded the day before');
select finish_notification(id, 'simulated', 'preview') from reminders;
select test.eq((select count(*) from claim_notifications(100)), 0::bigint, 'once');
reset role;

select test.starts_in(:'nell', interval '22 hours', interval '5 days');
set role service_role;
select test.eq((select count(*) from claim_notifications(100)), 1::bigint,
  'and again if it has been moved since');
reset role;

select test.book_online('other-mail', :'CUT_O', 21, 12, 'Soon', repeat('s', 43)) as soon \gset
select test.starts_in(:'soon', interval '5 hours', interval '1 minute');
set role service_role;
select test.eq((select count(*) from claim_notifications(100)), 0::bigint,
  'nobody is reminded of what they booked a minute ago');
reset role;

select test.starts_in(:'soon', interval '20 hours', interval '5 days');
update businesses set reminder_lead_min = null where id = :'OTHER';
set role service_role;
select test.eq((select count(*) from claim_notifications(100)), 0::bigint,
  'a salon can do without reminders');
reset role;
update businesses set reminder_lead_min = 1440 where id = :'OTHER';
update appointments set status = 'cancelled' where id = :'soon';
update notifications set status = 'sent' where appointment_id = :'soon';
-- Cancelled long ago, or having just been told would be reason enough.
update appointment_events set created_at = now() - interval '5 days' where appointment_id = :'soon';
set role service_role;
select test.eq((select count(*) from claim_notifications(100)), 0::bigint,
  'nobody is reminded of what is cancelled');
reset role;

select test.raises($$update businesses set reminder_lead_min = 5 where slug = 'other-mail'$$, '23514',
  'a reminder five minutes ahead is refused');

-- ── Leaving ──────────────────────────────────────────────────────────────

delete from customers where id = (select customer_id from appointments where id = :'nell');
select test.eq((select count(*) from notifications where appointment_id = :'nell'), 0::bigint,
  'erasing a customer erases the messages to them');
