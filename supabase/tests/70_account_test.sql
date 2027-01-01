-- A salon's own account: what its plan allows, how it is closed, and what is
-- left of it afterwards (nothing) or of anybody else (everything).

\set SALON   '70000000-0000-4000-8000-0000000000b1'
\set OTHER   '70000000-0000-4000-8000-0000000000b2'
\set OWNER   '70000000-0000-4000-8000-0000000000a1'
\set PARTNER '70000000-0000-4000-8000-0000000000a2'
\set OWNER_O '70000000-0000-4000-8000-0000000000a3'
\set NOBODY  '70000000-0000-4000-8000-0000000000a4'
\set ANA     '70000000-0000-4000-8000-0000000000d1'
\set BEN     '70000000-0000-4000-8000-0000000000d2'
\set CAS     '70000000-0000-4000-8000-0000000000d3'
\set CUT     '70000000-0000-4000-8000-0000000000e1'

insert into auth.users (id, email) values
  (:'OWNER', 'owner@account.example'), (:'PARTNER', 'partner@account.example'),
  (:'OWNER_O', 'owner@other-account.example'), (:'NOBODY', 'nobody@account.example');
insert into businesses (id, name, slug, timezone, online_booking_enabled) values
  (:'SALON', 'Account Salon', 'account-salon', 'America/New_York', true),
  (:'OTHER', 'Other Account', 'other-account', 'America/New_York', true);
insert into profiles (id, business_id, full_name) values
  (:'OWNER', :'SALON', 'Owner'), (:'PARTNER', :'SALON', 'Partner'), (:'OWNER_O', :'OTHER', 'Other');

-- ── Plans ────────────────────────────────────────────────────────────────

select test.eq(
  (select array_agg(plan || ':' || coalesce(staff_limit::text, 'any')) from subscriptions
    where business_id in (:'SALON', :'OTHER')),
  array['preview:any', 'preview:any'],
  'plans: every salon starts on the free preview, with no limit');

set role authenticated;
select test.sign_in(:'OWNER');
insert into staff (id, business_id, name, role) values
  (:'ANA', :'SALON', 'Ana', 'stylist'), (:'BEN', :'SALON', 'Ben', 'stylist'),
  (:'CAS', :'SALON', 'Cas', 'stylist');
select test.eq((select count(*) from staff), 3::bigint, 'plans: without a limit anyone can be added');
select test.raises($$update subscriptions set staff_limit = null, plan = 'business'$$, '42501',
  'plans: a salon cannot put itself on another plan');
select test.raises($$delete from subscriptions$$, '42501', 'plans: nor get rid of the one it has');
reset role;

update subscriptions set plan = 'starter', staff_limit = 2 where business_id = :'SALON';

set role authenticated;
select test.sign_in(:'OWNER');
select test.raises_message(
  format($$insert into staff (business_id, name, role) values (%L, 'Dee', 'stylist')$$, :'SALON'),
  'staff_limit_reached', 'plans: nobody joins a team that is full');
select test.accepts(
  $$update staff set name = 'Ana B', is_active = true where name = 'Ana'$$,
  'plans: a team over its limit can still be edited');
select test.accepts($$update staff set is_active = false where name in ('Ben', 'Cas')$$,
  'plans: and people can leave it');
select test.accepts($$update staff set is_active = true where name = 'Ben'$$,
  'plans: coming back is fine while there is room');
select test.raises_message($$update staff set is_active = true where name = 'Cas'$$,
  'staff_limit_reached', 'plans: and refused once there is not');
select test.accepts(
  format($$insert into staff (business_id, name, role, is_active) values (%L, 'Eve', 'stylist', false)$$, :'SALON'),
  'plans: somebody who has left does not count');
select test.accepts($$update staff set is_active = false where name = 'Ben'$$, 'plans: making room');
select test.raises_message(
  format($$insert into staff (business_id, name, role) values (%1$L, 'Flo', 'stylist'), (%1$L, 'Gus', 'stylist')$$, :'SALON'),
  'staff_limit_reached', 'plans: adding several at once does not get around it');
select test.eq((select count(*) from staff where name in ('Flo', 'Gus')), 0::bigint,
  'plans: and then none of them is added');

select test.sign_in(:'OWNER_O');
select test.accepts(
  format($$insert into staff (business_id, name, role) values
    (%1$L, 'Hal', 'stylist'), (%1$L, 'Ida', 'stylist'), (%1$L, 'Jon', 'stylist')$$, :'OTHER'),
  'plans: another salon''s limit is no concern of ours');
select test.raises(
  format($$insert into staff (business_id, name, role) values (%L, 'Kim', 'stylist')$$, :'SALON'),
  '42501', 'plans: and a stranger learns nothing about whether it has been reached');
reset role;

-- ── Closing ──────────────────────────────────────────────────────────────

insert into services (id, business_id, name, category, duration_min, price_cents)
  values (:'CUT', :'SALON', 'Cut', 'hair', 60, 6000);
insert into staff_services values (:'SALON', :'ANA', :'CUT');
insert into business_hours (business_id, weekday, starts_min, ends_min)
  select b, d, 0, 1440 from unnest(array[:'SALON', :'OTHER']::uuid[]) b, generate_series(0, 6) d;
insert into staff_hours values (default, :'SALON', :'ANA', 1, 540, 600);
insert into staff_breaks values (default, :'SALON', :'ANA', 1, 540, 550);
insert into business_closures (business_id, starts_on, ends_on) values (:'SALON', '2030-01-01', '2030-01-01');
insert into staff_time_off (business_id, staff_id, starts_at, ends_at)
  values (:'SALON', :'ANA', '2030-01-02 00:00+00', '2030-01-03 00:00+00');
select create_booking('account-salon', :'CUT', null,
  date_trunc('day', now()) + interval '3 days 12 hours',
  'Rita', 'rita@example.com', '555-0100', null, 6000, repeat('7', 43)) is not null as booked \gset
select test.ok(:'booked', 'closing: a customer has booked in the meantime');

set role authenticated;
select test.sign_in(:'NOBODY');
select test.raises_message($$select close_account('Account Salon')$$, 'no_salon',
  'closing: takes a salon to close');
select test.sign_in(:'OWNER');
select test.raises_message($$select close_account('Other Account')$$, 'wrong_name',
  'closing: takes the name of one''s own salon');
select test.raises_message($$select close_account('')$$, 'wrong_name',
  'closing: and not an empty one');
select test.raises_message($$select close_account(null)$$, 'wrong_name',
  'closing: or none at all');
select test.eq((select count(*) from account_closures), 0::bigint, 'closing: nothing happened yet');
select test.ok((select online_booking_enabled from businesses), 'closing: customers can still book');

select test.eq(close_account('  account salon '), now() + interval '30 days',
  'closing: leaves thirty days to change one''s mind');
select test.ok(not (select online_booking_enabled from businesses),
  'closing: and takes no more bookings from the first of them');
select test.eq((select count(*) from appointments where status in ('pending', 'confirmed')), 1::bigint,
  'closing: those already made go ahead');
select test.raises_message($$update businesses set online_booking_enabled = true$$, 'account_closing',
  'closing: online booking stays off meanwhile');
select test.accepts($$update businesses set phone = '555-0199'$$, 'closing: anything else can still be changed');
select test.raises($$update account_closures set delete_after = now()$$, '42501',
  'closing: the wait cannot be cut short');
select test.raises($$insert into account_closures (business_id, delete_after)
    values ('70000000-0000-4000-8000-0000000000b2', now())$$, '42501',
  'closing: nor somebody else''s salon put on the list');
reset role;

update account_closures set delete_after = now() + interval '9 days' where business_id = :'SALON';
set role authenticated;
select test.sign_in(:'PARTNER');
select test.ok(close_account('Account Salon') < now() + interval '9 days',
  'closing: asking again does not start the wait over');
select test.sign_in(:'OWNER_O');
select test.accepts($$select keep_account()$$, 'closing: keeping one salon open');
select test.eq((select count(*) from account_closures), 0::bigint, 'closing: only shows one''s own');
reset role;
select test.eq((select count(*) from account_closures where business_id = :'SALON'), 1::bigint,
  'closing: another salon''s change of mind leaves ours alone');

set role authenticated;
select test.sign_in(:'PARTNER');
select test.accepts($$select keep_account()$$, 'closing: anyone in the salon can call it off');
select test.accepts($$update businesses set online_booking_enabled = true$$,
  'closing: and then take bookings again');
select test.accepts($$select close_account('Account Salon')$$, 'closing: once more, for good');
reset role;
select test.sign_out();

-- ── Deleting ─────────────────────────────────────────────────────────────

set role authenticated;
select test.raises($$select delete_closed_accounts()$$, '42501', 'deleting: is not for salons');
set role anon;
select test.raises($$select delete_closed_accounts()$$, '42501', 'deleting: nor for strangers');
select test.raises($$select close_account('Account Salon')$$, '42501', 'closing: nor is closing one');
reset role;

set role service_role;
select test.eq(delete_closed_accounts(), 0, 'deleting: nothing goes before its time');
reset role;
select test.eq((select count(*) from businesses where id = :'SALON'), 1::bigint, 'deleting: the salon is still there');

-- How many rows each table holds for a salon, for every table that has any.
create function test.rows_of(salon uuid) returns table (tbl text, n bigint)
language plpgsql as $$
begin
  for tbl in
    select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid
     where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and c.relkind = 'r'
       and a.attname = 'business_id' and not a.attisdropped
     order by 1
  loop
    execute format('select count(*) from %s where business_id = $1',
      coalesce(to_regclass('public.' || tbl), to_regclass('private.' || tbl))) into n using salon;
    return next;
  end loop;
end
$$;
select test.eq((select array_agg(tbl) from test.rows_of(:'SALON') where n = 0), null::text[],
  'deleting: the salon has something in every table there is');
create temporary table others as select * from test.rows_of(:'OTHER');

insert into auth.audit_log_entries (payload)
select json_build_object('action', 'login', 'actor_id', u.id, 'actor_username', u.email)
  from auth.users u where u.email like '%account.example';

update account_closures set delete_after = now() - interval '1 second' where business_id = :'SALON';
set role service_role;
select test.eq(delete_closed_accounts(), 1, 'deleting: a salon whose time is up');
select test.eq(delete_closed_accounts(), 0, 'deleting: only happens once');
reset role;

select test.eq((select array_agg(tbl) from test.rows_of(:'SALON') where n > 0), null::text[],
  'deleting: leaves nothing of it in any table');
select test.eq((select count(*) from businesses where id = :'SALON'), 0::bigint, 'deleting: nor the salon itself');
select test.eq(
  (select count(*) from private.booking_links where appointment_id not in (select id from appointments)),
  0::bigint, 'deleting: nor links to what its customers booked');
select test.eq(get_booking(repeat('7', 43)), null::jsonb, 'deleting: which now lead nowhere');
select test.eq(
  (select array_agg(email order by email) from auth.users where email like '%account.example'),
  array['nobody@account.example', 'owner@other-account.example'],
  'deleting: takes the people who signed in for it along, and nobody else');
select test.eq(
  (select array_agg(payload ->> 'actor_username' order by payload ->> 'actor_username')
     from auth.audit_log_entries),
  array['nobody@account.example', 'owner@other-account.example'],
  'deleting: and what the sign-in service wrote down about them');
select test.eq(
  (select array_agg(tbl) from (select * from test.rows_of(:'OTHER') except select * from others) d),
  null::text[], 'deleting: nothing of the other salon''s is touched');
