-- Appointment integrity: no accidental double booking, prices that don't
-- change after the fact, and status changes that follow the rules whichever
-- client makes them.
--
-- Safe for existing rows. Nothing is deleted or moved, and appointments that
-- already overlap are kept and marked rather than blocking the migration.

create type appointment_source as enum ('staff', 'online');

alter table appointments
  -- What the service cost when it was booked. Reports and customer totals
  -- used the service's *current* price, so repricing rewrote past revenue.
  add column price_cents integer,
  add column source appointment_source not null default 'staff',
  -- Online only: whether the customer asked for this person or accepted
  -- anyone. Null for bookings the salon made.
  add column staff_requested boolean,
  -- As typed when booking online. The customer record is matched by email and
  -- never overwritten by an anonymous form, so a difference stays visible.
  add column contact_name text,
  add column contact_phone text,
  add column customer_note text,
  add column staff_note text,
  -- Copied from the service so later edits to it don't move old bookings.
  add column buffer_before_min integer not null default 0,
  add column buffer_after_min  integer not null default 0,
  -- The time this appointment keeps its staff member occupied, buffers
  -- included. Maintained by the trigger below; anything supplied is ignored.
  add column busy tstzrange,
  -- Set when the salon deliberately books over an existing appointment.
  add column overlap_allowed boolean not null default false,
  add column updated_at timestamptz not null default now();

-- ── Backfill ─────────────────────────────────────────────────────────────
-- The price actually charged was never recorded, so today's service price is
-- the closest available figure. It is what reports already showed.

update appointments a
   set price_cents = s.price_cents,
       busy = tstzrange(a.starts_at, a.ends_at, '[)')
  from services s
 where s.id = a.service_id;

-- One pass over each person's diary in order, instead of comparing every
-- appointment with every other: the table can't be used while this runs.
do $$
declare
  marked bigint;
begin
  with diary as (
    select id,
           lower(busy) as starts,
           upper(busy) as ends,
           max(upper(busy)) over (person rows between unbounded preceding and 1 preceding)
             as taken_until,
           lead(lower(busy)) over person as next_starts
      from appointments
     where status in ('pending', 'confirmed')
    window person as (partition by business_id, staff_id order by lower(busy), id)
  )
  update appointments a
     set overlap_allowed = true
    from diary d
   where d.id = a.id
     and (d.taken_until > d.starts or d.next_starts < d.ends);
  get diagnostics marked = row_count;

  if marked > 0 then
    raise notice
      '0005: % open appointment(s) already overlap another one for the same staff member. They were kept and marked overlap_allowed; review them in the calendar.',
      marked;
  end if;
end
$$;

alter table appointments
  alter column price_cents set not null,
  alter column busy set not null,
  add constraint appointments_price_check check (price_cents >= 0),
  add constraint appointments_buffers_check
    check (buffer_before_min between 0 and 120 and buffer_after_min between 0 and 120),
  add constraint appointments_customer_note_length_check
    check (char_length(customer_note) <= 500),
  add constraint appointments_staff_note_length_check
    check (char_length(staff_note) <= 1000),
  -- Target for the history and message tables' composite foreign keys.
  add constraint appointments_business_id_id_key unique (business_id, id);

-- ── One person, one appointment at a time ────────────────────────────────
-- A constraint rather than a check in application code, because two requests
-- can both look, both see a free slot, and both write. With this, the second
-- one waits for the first to commit and is then refused with 23P01.
--
-- `business_id` is part of the key so that a row pointing at another salon's
-- staff member is only ever compared with the caller's own appointments: it
-- fails on the foreign key and says nothing about the other salon's diary.
--
-- Pending appointments count, so an unanswered request holds its time.

alter table appointments
  add constraint appointments_no_overlap
    exclude using gist (
      business_id with =,
      staff_id with =,
      busy with &&
    )
    where (status in ('pending', 'confirmed') and not overlap_allowed);

-- ── What every write goes through ────────────────────────────────────────
-- Status rules used to live only in the app, so a direct API call could skip
-- them. A finished appointment can now also be reopened to correct a mistake;
-- 0006 records every change, which is what makes that safe to allow.
--
-- Runs as the caller, so its lookups see only what RLS lets the caller see.

create function private.prepare_appointment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  service_price integer;
  service_before integer;
  service_after integer;
  retimed boolean := tg_op = 'INSERT';
  allowed boolean;
begin
  if tg_op = 'UPDATE' then
    retimed := new.starts_at is distinct from old.starts_at
      or new.ends_at is distinct from old.ends_at
      or new.staff_id is distinct from old.staff_id;
    new.updated_at := now();
  end if;

  -- ── Where it came from ──
  -- Customers are written to about what they booked online, so a salon can't
  -- be the one to say that they did. The public booking functions announce
  -- themselves, in a setting that API callers can't reach.
  if auth.uid() is not null
     and current_setting('salonflow.actor', true) is distinct from 'customer' then
    new.source := case when tg_op = 'INSERT' then 'staff' else old.source end;
  end if;

  -- ── Status ──
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    allowed := case old.status::text
      when 'pending' then true
      when 'confirmed' then
        new.status::text in ('completed', 'cancelled', 'no-show')
        -- A customer who moves a booking at a salon that approves each one is
        -- asking again.
        or (new.status::text = 'pending' and retimed)
      else new.status::text = 'confirmed'
    end;
    if not allowed then
      raise exception 'invalid_status_transition' using errcode = '23514';
    end if;
  end if;

  -- ── Price and buffers, copied from the service ──
  if tg_op = 'INSERT' or new.service_id is distinct from old.service_id then
    select s.price_cents, s.buffer_before_min, s.buffer_after_min
      into service_price, service_before, service_after
      from public.services s
     where s.id = new.service_id
       and s.business_id = new.business_id;

    -- A service the caller can't see leaves these null. Zero lets the row get
    -- as far as its foreign key, which refuses it with the right error.
    if tg_op = 'UPDATE' then
      new.price_cents := coalesce(service_price, 0);
    else
      new.price_cents := coalesce(new.price_cents, service_price, 0);
    end if;
    new.buffer_before_min := coalesce(service_before, 0);
    new.buffer_after_min := coalesce(service_after, 0);
  end if;

  if new.ends_at > new.starts_at then
    new.busy := tstzrange(
      new.starts_at - make_interval(mins => new.buffer_before_min),
      new.ends_at + make_interval(mins => new.buffer_after_min),
      '[)'
    );
  else
    -- Leave it to the ordering check on the table, which names the problem.
    new.busy := tstzrange(new.starts_at, new.starts_at, '[]');
  end if;

  -- ── Time already taken by a deliberate double booking ──
  -- The constraint skips rows marked overlap_allowed, so without this their
  -- time would look free to the next caller. The lock makes everyone writing
  -- to one person's diary take turns: the check below then sees whatever the
  -- previous writer committed, instead of racing it.
  --
  -- Accepting a request takes no time that it didn't already hold, whatever
  -- has been booked over it since.
  --
  -- The salon is part of the lock's name because this runs before anything
  -- has checked that the person works there. Staff ids are public: without
  -- it, a write at another salon could keep this one waiting.
  if new.status in ('pending', 'confirmed')
     and (retimed
          or old.status not in ('pending', 'confirmed')
          or new.overlap_allowed is distinct from old.overlap_allowed) then
    perform pg_advisory_xact_lock(
      hashtextextended('appointments:' || new.business_id || ':' || new.staff_id, 0));

    if not new.overlap_allowed and exists (
      select 1
        from public.appointments other
       where other.business_id = new.business_id
         and other.staff_id = new.staff_id
         and other.id <> new.id
         and other.overlap_allowed
         and other.status in ('pending', 'confirmed')
         and other.busy && new.busy
    ) then
      raise exception 'appointment_overlap' using errcode = '23P01';
    end if;
  end if;

  return new;
end;
$$;

create trigger appointments_prepare
  before insert or update on appointments
  for each row execute function private.prepare_appointment();

-- ── Staff with history can't be deleted out from under it ────────────────
-- The cascade silently erased past appointments, and the revenue they
-- represented, along with the person. Services have always been restricted
-- for this reason; staff now are too, and `staff.is_active` retires them.

alter table appointments
  drop constraint appointments_staff_fkey,
  add  constraint appointments_staff_fkey
    foreign key (business_id, staff_id)
    references staff (business_id, id)
    on delete restrict;

-- ── Customer stats from recorded prices ──────────────────────────────────
-- Existing columns keep their names, types, and order; the new ones follow.

create or replace view customer_stats
  with (security_invoker = true) as
select
  c.id as customer_id,
  count(a.id) filter (where a.status = 'completed')                as total_visits,
  coalesce(sum(a.price_cents) filter (where a.status = 'completed'), 0)::integer
                                                                   as total_spent_cents,
  max(a.starts_at) filter (where a.status = 'completed')           as last_visit,
  count(a.id) filter (where a.status = 'no-show')                  as no_shows,
  min(a.starts_at) filter (
    where a.status in ('pending', 'confirmed') and a.starts_at > now()
  )                                                                as next_visit,
  min(a.starts_at) filter (
    where a.status not in ('cancelled', 'no-show')
  )                                                                as first_visit
from customers c
left join appointments a on a.customer_id = c.id
group by c.id;

-- Matching an online booking to an existing customer.
create index customers_email_idx on customers (business_id, lower(email));

-- What each booking looks up: who has the least on that day, when they are
-- busy, and how many online bookings the salon had in the last hour. The
-- first one takes over from the index on staff_id alone.
create index appointments_staff_day_idx on appointments (staff_id, starts_at);
drop index appointments_staff_idx;
create index appointments_open_busy_idx on appointments using gist (staff_id, busy)
  where status in ('pending', 'confirmed');
create index appointments_online_created_idx on appointments (business_id, created_at)
  where source = 'online';
