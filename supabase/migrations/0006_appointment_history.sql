-- Appointment history: who booked, moved, confirmed, or cancelled, and when.
--
-- Once customers can change bookings themselves, "it says cancelled and I
-- didn't touch it" has to have an answer. The record is written by the
-- database, so it covers every client and nobody can edit it — including the
-- salon it belongs to.

create type appointment_event_kind as enum ('booked', 'moved', 'status');
create type appointment_actor as enum ('staff', 'customer', 'system');

create table appointment_events (
  id             bigint generated always as identity primary key,
  business_id    uuid not null,
  appointment_id uuid not null,
  kind           appointment_event_kind not null,
  actor          appointment_actor not null,
  -- The member of the salon, when it was one. Null once their login is gone.
  actor_id       uuid references profiles (id) on delete set null,
  from_status    appointment_status,
  to_status      appointment_status,
  from_starts_at timestamptz,
  to_starts_at   timestamptz,
  from_staff_id  uuid,
  to_staff_id    uuid,
  created_at     timestamptz not null default now(),
  constraint appointment_events_appointment_fkey
    foreign key (business_id, appointment_id)
    references appointments (business_id, id) on delete cascade
);

create index appointment_events_appointment_idx
  on appointment_events (appointment_id, id);
-- For letting go of somebody whose login is deleted.
create index appointment_events_actor_idx
  on appointment_events (actor_id) where actor_id is not null;

alter table appointment_events enable row level security;

create policy "members read appointment history"
  on appointment_events for select
  using (business_id = (select current_business_id()));

-- With no other policy, RLS already refuses writes. Taking the privilege away
-- as well means a policy added by mistake later doesn't open them up.
revoke all on appointment_events from anon, authenticated;
grant select on appointment_events to authenticated;

-- Definer rights, because the caller has none on the table. It records only
-- what just happened to the row that fired it.
create function private.record_appointment_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  who public.appointment_actor;
  member uuid;
begin
  -- The public booking functions declare themselves, since a signed-in owner
  -- can use the public page too. The setting isn't reachable by API callers.
  if current_setting('salonflow.actor', true) = 'customer' then
    who := 'customer';
  else
    select id into member from public.profiles where id = auth.uid();
    who := case when member is null then 'system' else 'staff' end;
  end if;

  if tg_op = 'INSERT' then
    insert into public.appointment_events
      (business_id, appointment_id, kind, actor, actor_id, to_status, to_starts_at, to_staff_id)
    values
      (new.business_id, new.id, 'booked', who, member, new.status, new.starts_at, new.staff_id);
    return null;
  end if;

  if new.starts_at is distinct from old.starts_at
     or new.staff_id is distinct from old.staff_id then
    insert into public.appointment_events
      (business_id, appointment_id, kind, actor, actor_id,
       from_starts_at, to_starts_at, from_staff_id, to_staff_id)
    values
      (new.business_id, new.id, 'moved', who, member,
       old.starts_at, new.starts_at, old.staff_id, new.staff_id);
  end if;

  if new.status is distinct from old.status then
    insert into public.appointment_events
      (business_id, appointment_id, kind, actor, actor_id, from_status, to_status)
    values
      (new.business_id, new.id, 'status', who, member, old.status, new.status);
  end if;

  return null;
end;
$$;

revoke execute on function private.record_appointment_event() from public;

create trigger appointments_record_event
  after insert or update on appointments
  for each row execute function private.record_appointment_event();
