-- The whole surface, table by table and function by function.
--
-- The other suites test what each feature should do. This one asks the
-- catalogue what exists and checks all of it, so that a table without RLS or
-- a function left open to the public fails here the day it is added, whether
-- or not anyone remembered to write a test for it.

\set BIZ_M   '50000000-0000-4000-8000-0000000000b1'
\set BIZ_N   '50000000-0000-4000-8000-0000000000b2'
\set USER_M  '50000000-0000-4000-8000-0000000000a1'
\set USER_N  '50000000-0000-4000-8000-0000000000a2'

-- ── What the catalogue says ──────────────────────────────────────────────

select test.eq(
  (select array_agg(c.relname::text) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
      and not c.relrowsecurity),
  null::text[], 'catalogue: every table in public has row-level security on');

select test.eq(
  (select array_agg(c.relname::text) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
      and not coalesce(c.reloptions::text[] @> array['security_invoker=true'], false)),
  null::text[], 'catalogue: every view in public runs with the caller''s rights');

-- Each addition here is a decision to let strangers call something.
select test.eq(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prokind = 'f'
      and p.prosecdef
      and has_function_privilege('anon', p.oid, 'execute')),
  array['cancel_booking', 'create_booking', 'get_booking', 'get_booking_page',
        'get_booking_schedule', 'reschedule_booking'],
  'catalogue: strangers can call exactly the booking functions with owner''s rights');
select test.eq(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prokind = 'f'
      and not p.prosecdef
      and has_function_privilege('anon', p.oid, 'execute')),
  array['current_business_id'],
  'catalogue: and nothing else but the tenant lookup, which tells them nothing');
select test.eq(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
    where p.prosecdef
      and p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and not coalesce(array_to_string(p.proconfig, ',') ~ 'search_path=', false)),
  null::text[], 'catalogue: every function with owner''s rights pins its search path');
select test.ok(
  not has_schema_privilege('anon', 'private', 'usage')
  and not has_schema_privilege('authenticated', 'private', 'usage'),
  'catalogue: the private schema is closed to API callers');

-- ── Two salons, one row of everything each ───────────────────────────────

create table test.matrix (
  tbl text primary key,
  -- Column to touch when attempting an update.
  col text not null,
  readable boolean not null default true,
  writable boolean not null default true
);
insert into test.matrix (tbl, col, readable, writable) values
  ('customers', 'name', true, true),
  ('staff', 'name', true, true),
  ('services', 'name', true, true),
  ('appointments', 'staff_note', true, true),
  ('staff_services', 'service_id', true, true),
  ('business_hours', 'ends_min', true, true),
  ('staff_hours', 'ends_min', true, true),
  ('staff_breaks', 'ends_min', true, true),
  ('business_closures', 'reason', true, true),
  ('staff_time_off', 'reason', true, true),
  ('appointment_events', 'actor', true, false),
  ('notifications', 'problem', true, false),
  ('subscriptions', 'plan', true, false),
  ('account_closures', 'delete_after', true, false);
grant select on test.matrix to anon, authenticated;

-- Tables keyed by something other than business_id, covered by hand below.
select test.eq(
  (select array_agg(c.relname::text order by c.relname) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and c.relname not in (select tbl from test.matrix)),
  array['businesses', 'profiles'],
  'matrix: covers every tenant table that exists');

insert into auth.users (id, email) values
  (:'USER_M', 'owner@matrix-m.example'), (:'USER_N', 'owner@matrix-n.example');
insert into businesses (id, name) values (:'BIZ_M', 'Matrix M'), (:'BIZ_N', 'Matrix N');
insert into profiles (id, business_id, full_name) values
  (:'USER_M', :'BIZ_M', 'M'), (:'USER_N', :'BIZ_N', 'N');

do $$
declare
  biz uuid;
  c uuid; s uuid; v uuid; a uuid;
begin
  foreach biz in array array['50000000-0000-4000-8000-0000000000b1',
                             '50000000-0000-4000-8000-0000000000b2']::uuid[] loop
    insert into customers (business_id, name) values (biz, 'Customer') returning id into c;
    insert into staff (business_id, name, role) values (biz, 'Staff', 'stylist') returning id into s;
    insert into services (business_id, name, category, duration_min, price_cents)
      values (biz, 'Service', 'hair', 60, 1000) returning id into v;
    insert into staff_services values (biz, s, v);
    insert into business_hours (business_id, weekday, starts_min, ends_min) values (biz, 1, 540, 600);
    insert into staff_hours (business_id, staff_id, weekday, starts_min, ends_min) values (biz, s, 1, 540, 600);
    insert into staff_breaks (business_id, staff_id, weekday, starts_min, ends_min) values (biz, s, 1, 540, 600);
    insert into business_closures (business_id, starts_on, ends_on) values (biz, '2026-12-25', '2026-12-25');
    insert into staff_time_off (business_id, staff_id, starts_at, ends_at)
      values (biz, s, '2026-07-01 00:00+00', '2026-07-02 00:00+00');
    insert into appointments (business_id, customer_id, staff_id, service_id, starts_at, ends_at)
      values (biz, c, s, v, '2026-06-01 10:00+00', '2026-06-01 11:00+00') returning id into a;
    insert into notifications (business_id, appointment_id, kind, starts_at)
      values (biz, a, 'booked', '2026-06-01 10:00+00');
    -- Its subscription came with it.
    insert into account_closures (business_id, delete_after) values (biz, now() + interval '30 days');
  end loop;
end
$$;

-- Runs one check against every table in the matrix, as the current role.
create function test.each_table(template text) returns table (tbl text, n bigint)
language plpgsql as $$
begin
  for tbl in select m.tbl from test.matrix m order by m.tbl loop
    begin
      n := test.affected(replace(replace(template, '%T', tbl),
             '%C', (select m.col from test.matrix m where m.tbl = each_table.tbl)));
    exception when insufficient_privilege then
      n := 0;
    end;
    return next;
  end loop;
end
$$;

set role authenticated;
select test.sign_in(:'USER_M');

select test.eq(
  (select array_agg(t.tbl) from test.each_table('select 1 from %T') t where t.n <> 1),
  null::text[], 'matrix: a member reads exactly their own row of everything');
select test.eq(
  (select array_agg(t.tbl) from test.each_table(
     $$select 1 from %T where business_id = '50000000-0000-4000-8000-0000000000b2'$$) t where t.n <> 0),
  null::text[], 'matrix: asking for the other salon''s rows by id finds nothing');
select test.eq(
  (select array_agg(t.tbl) from test.each_table(
     $$update %T set %C = %C where business_id = '50000000-0000-4000-8000-0000000000b2'$$) t where t.n <> 0),
  null::text[], 'matrix: nothing of the other salon''s can be updated');
select test.eq(
  (select array_agg(t.tbl) from test.each_table(
     $$delete from %T where business_id = '50000000-0000-4000-8000-0000000000b2'$$) t where t.n <> 0),
  null::text[], 'matrix: nothing of the other salon''s can be deleted');

-- Moving a row out to another salon is a write into that salon.
do $$
declare
  t text;
begin
  for t in select tbl from test.matrix where writable order by tbl loop
    perform test.raises(
      format($q$update %I set business_id = '50000000-0000-4000-8000-0000000000b2'$q$, t),
      '42501', format('matrix: %s cannot be handed to the other salon', t));
  end loop;
end
$$;

select test.eq((select count(*) from businesses), 1::bigint, 'businesses: only one''s own is readable');
select test.eq(
  test.affected($$update businesses set name = 'Taken over' where id = '50000000-0000-4000-8000-0000000000b2'$$),
  0::bigint, 'businesses: another''s cannot be renamed');
select test.raises($$insert into businesses (name) values ('Sneaky')$$, '42501',
  'businesses: cannot be created outside sign-up');
select test.eq(test.affected($$delete from businesses$$), 0::bigint,
  'businesses: cannot be deleted through the API');
select test.eq((select count(*) from profiles), 1::bigint, 'profiles: only one''s own is readable');
select test.eq(
  test.affected($$update profiles set business_id = '50000000-0000-4000-8000-0000000000b2'$$),
  0::bigint, 'profiles: a member cannot move themselves into another salon');
select test.raises(
  $$insert into profiles (id, business_id, full_name) values
    ('50000000-0000-4000-8000-0000000000a1', '50000000-0000-4000-8000-0000000000b2', 'M')$$,
  '42501', 'profiles: nor add themselves to one');

-- ── A stranger ───────────────────────────────────────────────────────────

reset role;
select test.sign_out();
set role anon;

select test.eq(
  (select array_agg(t.tbl) from test.each_table('select 1 from %T') t where t.n <> 0),
  null::text[], 'matrix: a stranger reads nothing from any table');
select test.eq(
  (select array_agg(t.tbl) from test.each_table('update %T set %C = %C') t where t.n <> 0),
  null::text[], 'matrix: a stranger updates nothing');
select test.eq(
  (select array_agg(t.tbl) from test.each_table('delete from %T') t where t.n <> 0),
  null::text[], 'matrix: a stranger deletes nothing');
select test.eq((select count(*) from businesses), 0::bigint, 'businesses: a stranger reads none');
select test.eq((select count(*) from customer_stats), 0::bigint, 'customer stats: a stranger reads none');

reset role;

-- ── And afterwards everything is still there ─────────────────────────────

select test.eq(
  (select count(*) from customers where business_id in (:'BIZ_M', :'BIZ_N'))
  + (select count(*) from appointments where business_id in (:'BIZ_M', :'BIZ_N'))
  + (select count(*) from staff_services where business_id in (:'BIZ_M', :'BIZ_N')),
  6::bigint, 'matrix: both salons'' data survived all of that');
