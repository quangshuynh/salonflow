-- Scheduling foundation: when a salon is open, who works when, and who can
-- perform which service.
--
-- Until now "opening hours" existed only as text in the booking dialog, and
-- nothing recorded a time zone. Both have to be data before availability can
-- be calculated, or enforced, for anyone other than the person at the desk.
--
-- Additive only. Every new column has a default and no existing column is
-- changed, so the previously deployed app keeps working against this schema.
-- Online booking is off for every business until its owner turns it on.

-- Supabase installs extensions into the `extensions` schema. btree_gist lets
-- an exclusion constraint combine plain equality (same staff member) with
-- range overlap (same time).
create extension if not exists btree_gist with schema extensions;

-- Helpers that must never be reachable through the Data API live here:
-- PostgREST only exposes `public`, and nobody else is granted usage.
create schema if not exists private;
revoke all on schema private from public;

-- Same function as 0001 with the table schema-qualified. Without that, a
-- caller that pins `search_path = ''` (as every function below does) would
-- fail inside this one, because a SQL function inherits its caller's path.
create or replace function current_business_id()
returns uuid
language sql
stable
as $$
  select business_id from public.profiles where id = auth.uid()
$$;

-- ── Businesses: time zone, public address, booking rules ─────────────────

alter table businesses
  -- IANA name. Every wall-clock time in the product is read in this zone.
  -- 'UTC' means "not chosen yet", and customers can't book on a clock that
  -- nobody chose. Places that live by it have a name of their own, such as
  -- Atlantic/Reykjavik.
  add column timezone text not null default 'UTC',
  -- The public address: /book/<slug>.
  add column slug text,
  add column about text,
  add column brand_color text not null default 'emerald',
  add column online_booking_enabled boolean not null default false,
  -- Start times are offered on this wall-clock grid.
  add column booking_interval_min integer not null default 15,
  -- Earliest a customer can book, measured from now.
  add column booking_min_notice_min integer not null default 120,
  -- Furthest ahead a customer can book, in calendar days.
  add column booking_max_advance_days integer not null default 60,
  -- Customers can cancel or move a booking online until this long before it.
  add column booking_change_notice_min integer not null default 1440,
  -- When false, online bookings arrive as `pending` and hold the time until
  -- the salon responds.
  add column booking_auto_confirm boolean not null default true;

alter table businesses
  add constraint businesses_slug_key unique (slug),
  add constraint businesses_slug_format_check
    check (slug ~ '^[a-z0-9]([a-z0-9-]{1,46})[a-z0-9]$'),
  add constraint businesses_enabled_needs_slug_check
    check (not online_booking_enabled or slug is not null),
  add constraint businesses_enabled_needs_timezone_check
    check (not online_booking_enabled or timezone <> 'UTC'),
  add constraint businesses_about_length_check
    check (char_length(about) <= 600),
  add constraint businesses_brand_color_check
    check (brand_color in ('emerald', 'rose', 'violet', 'sky', 'amber', 'slate')),
  add constraint businesses_booking_interval_check
    check (booking_interval_min in (5, 10, 15, 20, 30, 60)),
  add constraint businesses_booking_min_notice_check
    check (booking_min_notice_min between 0 and 43200),
  add constraint businesses_booking_max_advance_check
    check (booking_max_advance_days between 1 and 365),
  add constraint businesses_booking_change_notice_check
    check (booking_change_notice_min between 0 and 20160);

-- A zone PostgreSQL cannot resolve would make every conversion below raise,
-- so refuse it when it is written instead of when a customer opens the page.
-- The shape check comes first because PostgreSQL also accepts POSIX strings
-- such as 'ABC5', which no browser understands.
create function private.check_business_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.timezone !~ '^(UTC|[A-Za-z_]+(/[A-Za-z0-9_+-]+)+)$' then
    raise exception 'Unknown time zone' using errcode = '22023';
  end if;
  -- Raises 22023 itself when the name is not in the time zone database.
  perform now() at time zone new.timezone;
  return new;
end;
$$;

create trigger businesses_check_timezone
  before insert or update of timezone on businesses
  for each row execute function private.check_business_timezone();

-- ── Services ─────────────────────────────────────────────────────────────

alter table services
  add column description text,
  -- Preparation and clean-up around the appointment. The customer is quoted
  -- the duration alone; the buffers only keep other appointments away.
  add column buffer_before_min integer not null default 0,
  add column buffer_after_min  integer not null default 0,
  -- Off the menu for new bookings, kept for history. A service with bookings
  -- can't be deleted, so this is how it is retired.
  add column is_active boolean not null default true,
  -- On the menu, but only bookable by the salon.
  add column online_booking boolean not null default true;

alter table services
  add constraint services_description_length_check
    check (char_length(description) <= 500),
  add constraint services_buffer_before_check
    check (buffer_before_min between 0 and 120),
  add constraint services_buffer_after_check
    check (buffer_after_min between 0 and 120);

-- ── Staff ────────────────────────────────────────────────────────────────

alter table staff
  -- Someone who has left keeps their appointment history.
  add column is_active boolean not null default true,
  -- Whether customers can choose them online.
  add column online_booking boolean not null default true,
  -- True: works whenever the salon is open. False: only during staff_hours,
  -- where no rows for a weekday means a day off.
  add column follows_business_hours boolean not null default true;

create table staff_services (
  business_id uuid not null,
  staff_id    uuid not null,
  service_id  uuid not null,
  primary key (staff_id, service_id),
  constraint staff_services_staff_fkey
    foreign key (business_id, staff_id)
    references staff (business_id, id) on delete cascade,
  constraint staff_services_service_fkey
    foreign key (business_id, service_id)
    references services (business_id, id) on delete cascade
);

create index staff_services_service_idx on staff_services (service_id);

-- ── Weekly hours ─────────────────────────────────────────────────────────
-- Minutes after local midnight; weekday 0 is Sunday, matching both SQL's
-- extract(dow) and JavaScript's getDay(). Several rows per weekday describe a
-- split day, and none means closed.
--
-- The range in each exclusion constraint is inclusive at both ends, so two
-- windows may not even touch: 9–12 and 12–5 has to be stored as 9–5. That
-- keeps "does this appointment fit inside one window" a complete test.

create table business_hours (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses (id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6),
  starts_min  smallint not null check (starts_min between 0 and 1439),
  ends_min    smallint not null check (ends_min between 1 and 1440),
  constraint business_hours_order_check check (ends_min > starts_min),
  constraint business_hours_no_overlap
    exclude using gist (
      business_id with =,
      weekday with =,
      int4range(starts_min, ends_min, '[]') with &&
    )
);

create table staff_hours (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  staff_id    uuid not null,
  weekday     smallint not null check (weekday between 0 and 6),
  starts_min  smallint not null check (starts_min between 0 and 1439),
  ends_min    smallint not null check (ends_min between 1 and 1440),
  constraint staff_hours_order_check check (ends_min > starts_min),
  constraint staff_hours_staff_fkey
    foreign key (business_id, staff_id)
    references staff (business_id, id) on delete cascade,
  -- Scoped by business so that an attempt to write against another salon's
  -- staff fails on the foreign key alone, never on what that person works.
  constraint staff_hours_no_overlap
    exclude using gist (
      business_id with =,
      staff_id with =,
      weekday with =,
      int4range(starts_min, ends_min, '[]') with &&
    )
);

create index staff_hours_business_idx on staff_hours (business_id, staff_id);

-- Recurring breaks, applied on top of whichever hours the person works.
create table staff_breaks (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  staff_id    uuid not null,
  weekday     smallint not null check (weekday between 0 and 6),
  starts_min  smallint not null check (starts_min between 0 and 1439),
  ends_min    smallint not null check (ends_min between 1 and 1440),
  constraint staff_breaks_order_check check (ends_min > starts_min),
  constraint staff_breaks_staff_fkey
    foreign key (business_id, staff_id)
    references staff (business_id, id) on delete cascade
);

create index staff_breaks_business_idx on staff_breaks (business_id, staff_id);

-- ── Exceptions ───────────────────────────────────────────────────────────

-- Whole days the salon is shut, as local calendar dates. Stored as dates
-- rather than instants so they stay the right days if the zone is corrected.
create table business_closures (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses (id) on delete cascade,
  starts_on   date not null,
  ends_on     date not null,
  -- Shown to customers, e.g. "New Year's Day".
  reason      text check (char_length(reason) <= 80),
  created_at  timestamptz not null default now(),
  constraint business_closures_order_check
    check (ends_on >= starts_on and ends_on - starts_on <= 366)
);

create index business_closures_range_idx on business_closures (business_id, ends_on);

-- One person unavailable for a stretch of time: leave, a sick day, a blocked
-- hour. Never exposed publicly with its reason.
create table staff_time_off (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  staff_id    uuid not null,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  reason      text check (char_length(reason) <= 80),
  created_at  timestamptz not null default now(),
  constraint staff_time_off_order_check
    check (ends_at > starts_at and ends_at - starts_at <= interval '366 days'),
  constraint staff_time_off_staff_fkey
    foreign key (business_id, staff_id)
    references staff (business_id, id) on delete cascade
);

create index staff_time_off_range_idx on staff_time_off (business_id, starts_at);
create index staff_time_off_staff_idx on staff_time_off (staff_id, starts_at);

-- ── Row-level security ───────────────────────────────────────────────────
-- Same rule as every other tenant table. The sub-select lets PostgreSQL
-- resolve the caller's business once per statement instead of once per row.

alter table staff_services    enable row level security;
alter table business_hours    enable row level security;
alter table staff_hours       enable row level security;
alter table staff_breaks      enable row level security;
alter table business_closures enable row level security;
alter table staff_time_off    enable row level security;

create policy "members manage staff services"
  on staff_services for all
  using (business_id = (select current_business_id()))
  with check (business_id = (select current_business_id()));

create policy "members manage business hours"
  on business_hours for all
  using (business_id = (select current_business_id()))
  with check (business_id = (select current_business_id()));

create policy "members manage staff hours"
  on staff_hours for all
  using (business_id = (select current_business_id()))
  with check (business_id = (select current_business_id()));

create policy "members manage staff breaks"
  on staff_breaks for all
  using (business_id = (select current_business_id()))
  with check (business_id = (select current_business_id()));

create policy "members manage closures"
  on business_closures for all
  using (business_id = (select current_business_id()))
  with check (business_id = (select current_business_id()));

create policy "members manage time off"
  on staff_time_off for all
  using (business_id = (select current_business_id()))
  with check (business_id = (select current_business_id()));

-- ── Existing businesses keep the behaviour they had ──────────────────────
-- The booking dialog has always advertised 8 AM–7 PM every day and allowed
-- anyone to perform anything. Record that, rather than leaving a salon that
-- predates this migration looking permanently closed.

insert into business_hours (business_id, weekday, starts_min, ends_min)
select b.id, d.weekday, 480, 1140
  from businesses b
 cross join generate_series(0, 6) as d (weekday);

insert into staff_services (business_id, staff_id, service_id)
select s.business_id, s.id, v.id
  from staff s
  join services v on v.business_id = s.business_id;

-- ── Saving a whole week at once ──────────────────────────────────────────
-- The Data API runs one statement per request, so replacing a set of rows
-- from the client could stop halfway and leave a salon with no hours. These
-- run in one transaction, as the caller, with RLS in force. Locking the
-- parent row makes two people saving at once last-write-wins instead of an
-- exclusion error.

--
-- A missing payload is refused: read as an empty list it would quietly close
-- the salon all week.

create function replace_business_hours(windows jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  tenant uuid := public.current_business_id();
begin
  if tenant is null then
    raise exception 'no_business' using errcode = '42501';
  end if;
  if jsonb_typeof(windows) is distinct from 'array' then
    raise exception 'hours must be a list' using errcode = '22023';
  end if;

  perform 1 from public.businesses where id = tenant for update;

  delete from public.business_hours where business_id = tenant;

  insert into public.business_hours (business_id, weekday, starts_min, ends_min)
  select tenant, w.weekday, w.starts_min, w.ends_min
    from jsonb_to_recordset(windows)
      as w (weekday smallint, starts_min smallint, ends_min smallint);
end;
$$;

create function save_staff_schedule(
  target_staff_id uuid,
  use_business_hours boolean,
  hours jsonb,
  breaks jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  tenant uuid := public.current_business_id();
begin
  if jsonb_typeof(hours) is distinct from 'array'
     or jsonb_typeof(breaks) is distinct from 'array' then
    raise exception 'hours and breaks must be lists' using errcode = '22023';
  end if;

  update public.staff
     set follows_business_hours = use_business_hours
   where id = target_staff_id
     and business_id = tenant;
  if not found then
    raise exception 'staff_not_found' using errcode = 'P0002';
  end if;

  delete from public.staff_hours  where staff_id = target_staff_id;
  delete from public.staff_breaks where staff_id = target_staff_id;

  insert into public.staff_hours (business_id, staff_id, weekday, starts_min, ends_min)
  select tenant, target_staff_id, w.weekday, w.starts_min, w.ends_min
    from jsonb_to_recordset(hours)
      as w (weekday smallint, starts_min smallint, ends_min smallint);

  insert into public.staff_breaks (business_id, staff_id, weekday, starts_min, ends_min)
  select tenant, target_staff_id, w.weekday, w.starts_min, w.ends_min
    from jsonb_to_recordset(breaks)
      as w (weekday smallint, starts_min smallint, ends_min smallint);
end;
$$;

create function set_staff_services(target_staff_id uuid, service_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  tenant uuid := public.current_business_id();
begin
  perform 1 from public.staff
    where id = target_staff_id and business_id = tenant for update;
  if not found then
    raise exception 'staff_not_found' using errcode = 'P0002';
  end if;

  if service_ids is null then
    raise exception 'services must be a list' using errcode = '22023';
  end if;

  delete from public.staff_services where staff_id = target_staff_id;
  insert into public.staff_services (business_id, staff_id, service_id)
  select distinct tenant, target_staff_id, id from unnest(service_ids) as id;
end;
$$;

create function set_service_staff(target_service_id uuid, staff_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  tenant uuid := public.current_business_id();
begin
  perform 1 from public.services
    where id = target_service_id and business_id = tenant for update;
  if not found then
    raise exception 'service_not_found' using errcode = 'P0002';
  end if;

  if staff_ids is null then
    raise exception 'staff must be a list' using errcode = '22023';
  end if;

  delete from public.staff_services where service_id = target_service_id;
  insert into public.staff_services (business_id, staff_id, service_id)
  select distinct tenant, id, target_service_id from unnest(staff_ids) as id;
end;
$$;

-- Supabase grants execute on new functions to anon by default. These are for
-- signed-in members only; RLS would stop anon anyway, but it should not be
-- the only thing that does.
revoke execute on function replace_business_hours(jsonb) from public, anon;
revoke execute on function save_staff_schedule(uuid, boolean, jsonb, jsonb) from public, anon;
revoke execute on function set_staff_services(uuid, uuid[]) from public, anon;
revoke execute on function set_service_staff(uuid, uuid[]) from public, anon;
grant execute on function replace_business_hours(jsonb) to authenticated;
grant execute on function save_staff_schedule(uuid, boolean, jsonb, jsonb) to authenticated;
grant execute on function set_staff_services(uuid, uuid[]) to authenticated;
grant execute on function set_service_staff(uuid, uuid[]) to authenticated;
