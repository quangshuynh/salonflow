-- Email to customers: what should go out, and what became of it.
--
-- The database decides that a message is due, in the same transaction as the
-- change it is about, so a booking can't be saved without its confirmation
-- or the other way round. Sending is somebody else's job: a process holding
-- the service key takes what is due (claim_notifications), hands it to an
-- email provider, and reports back (finish_notification).
--
-- Until such a process runs, messages wait here as 'queued'. Nothing in the
-- app may call them sent, because they aren't.
--
-- Only about bookings customers made online: there they typed the address
-- for exactly this. Somebody whose details the salon wrote down never
-- agreed to be written to.

create type notification_kind as enum (
  'requested',  -- booked, and the salon still has to say yes
  'booked',     -- booked and confirmed in one go
  'confirmed',  -- the salon said yes
  'declined',   -- the salon said no
  'cancelled',  -- called off by either side
  'changed',    -- another time, or somebody else doing it
  'reminder'
);

create type notification_status as enum (
  'queued',
  'sending',
  'sent',       -- a provider that delivers has taken it
  'simulated',  -- a provider that delivers to nobody has
  'failed',     -- given up on
  'skipped'     -- there was no longer any point
);

-- How long before a visit to send a reminder. Null for none.
alter table businesses
  add column reminder_lead_min integer default 1440
    constraint businesses_reminder_lead_check check (reminder_lead_min between 60 and 10080);

create table notifications (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null,
  appointment_id uuid not null,
  kind           notification_kind not null,
  status         notification_status not null default 'queued',
  -- When the visit was, as far as this message knows. Past it, there is no
  -- point in sending.
  starts_at      timestamptz not null,
  due_at         timestamptz not null default now(),
  attempts       smallint not null default 0,
  -- How often in a row it was taken by somebody who never reported back.
  abandoned      smallint not null default 0,
  claimed_at     timestamptz,
  finished_at    timestamptz,
  provider       text,
  provider_ref   text,
  -- A code, never a provider's own words, which can repeat the address. The
  -- address isn't here either: it's looked up when the message goes out.
  problem        text constraint notifications_problem_check check (problem ~ '^[a-z_]{1,40}$'),
  created_at     timestamptz not null default now(),
  constraint notifications_appointment_fkey
    foreign key (business_id, appointment_id)
    references appointments (business_id, id) on delete cascade
);

create index notifications_appointment_idx on notifications (appointment_id, created_at);
create index notifications_queued_idx on notifications (due_at) where status = 'queued';
create index notifications_sending_idx on notifications (claimed_at) where status = 'sending';
-- One reminder for each time a visit has been set for.
create unique index notifications_reminder_key
  on notifications (appointment_id, starts_at) where kind = 'reminder';
create index appointments_reminder_idx
  on appointments (starts_at) where source = 'online' and status = 'confirmed';

alter table notifications enable row level security;

create policy "members read what was sent for their salon"
  on notifications for select
  using (business_id = (select current_business_id()));

revoke all on notifications from anon, authenticated;
grant select on notifications to authenticated;

-- ── Deciding ─────────────────────────────────────────────────────────────

-- Definer rights, because nobody who books or edits may write to the queue.
create function private.queue_customer_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  open constant public.appointment_status[] := array['pending', 'confirmed'];
  by_customer constant boolean :=
    coalesce(current_setting('salonflow.actor', true), '') = 'customer';
  message public.notification_kind;
  untold  boolean := false;
begin
  -- Whatever hasn't gone out yet describes the booking as it was.
  if tg_op = 'UPDATE' then
    with overtaken as (
      update public.notifications n
         set status = 'skipped', problem = 'superseded', finished_at = now()
       where n.appointment_id = new.id and n.status = 'queued'
      returning n.kind
    )
    select coalesce(bool_or(o.kind = 'changed'), false) into untold from overtaken o;
  end if;

  -- Putting the books straight afterwards is between the salon and itself.
  if new.starts_at <= now() then
    return null;
  end if;

  if tg_op = 'INSERT' then
    message := case new.status when 'pending' then 'requested' when 'confirmed' then 'booked' end;
  elsif new.status = 'cancelled' and old.status = any (open) then
    message := case
      when old.status = 'pending' and not by_customer then 'declined' else 'cancelled' end;
  elsif new.status = any (open) and old.status = any (open)
        and (new.starts_at, new.staff_id) is distinct from (old.starts_at, old.staff_id) then
    -- Says whether it still has to be confirmed, so one message is enough.
    message := 'changed';
  elsif new.status = 'confirmed' and old.status in ('pending', 'cancelled') then
    -- "Confirmed" would pass over a new time that they haven't heard about.
    message := case when untold then 'changed' else 'confirmed' end;
  end if;

  if message is not null then
    insert into public.notifications (business_id, appointment_id, kind, starts_at)
    values (new.business_id, new.id, message, new.starts_at);
  end if;
  return null;
end;
$$;

revoke execute on function private.queue_customer_email() from public;

create trigger appointments_queue_email_on_insert
  after insert on appointments
  for each row when (new.source = 'online')
  execute function private.queue_customer_email();

create trigger appointments_queue_email_on_update
  after update on appointments
  for each row when (
    new.source = 'online'
    and (new.status, new.starts_at, new.staff_id)
        is distinct from (old.status, old.starts_at, old.staff_id))
  execute function private.queue_customer_email();

-- ── Sending ──────────────────────────────────────────────────────────────

-- Hands over up to so many messages that are due, and marks them as being
-- sent so that nobody else is given them too.
--
-- Each comes with a new link to the booking. It exists in that email and
-- nowhere else: the table keeps a hash, like for the link made when booking.
create function claim_notifications(p_limit integer)
returns table (
  id             uuid,
  appointment_id uuid,
  kind           notification_kind,
  email          text,
  token          text,
  details        jsonb
)
language plpgsql
security definer
set search_path = ''
-- Compiling this takes ten times as long as running it.
set jit = off
as $$
begin
  -- Taken by somebody who never reported back. It may have gone out after
  -- all; a second copy is better than none, and providers that can tell
  -- repeats apart are given the id to do it by. Not one copy after another,
  -- though: whatever stops the report might stop it every time.
  update public.notifications n
     set status = (case when n.abandoned >= 4 then 'failed' else 'queued' end)
                    ::public.notification_status,
         finished_at = case when n.abandoned >= 4 then now() end,
         abandoned = n.abandoned + 1,
         problem = 'abandoned',
         claimed_at = null
   where n.status = 'sending' and n.claimed_at < now() - interval '10 minutes';

  -- Reminders are worked out here rather than booked in advance, so nothing
  -- has to be kept in step when a visit moves or the salon changes its mind.
  -- Whoever agreed to a time when it was already this close has just been
  -- told about it.
  insert into public.notifications (business_id, appointment_id, kind, starts_at)
  select a.business_id, a.id, 'reminder', a.starts_at
    from public.appointments a
    join public.businesses b on b.id = a.business_id
   where a.source = 'online' and a.status = 'confirmed'
     and a.starts_at > now()
     and a.starts_at <= now() + make_interval(mins => b.reminder_lead_min)
     and a.starts_at - make_interval(mins => b.reminder_lead_min) >= (
           select max(e.created_at) from public.appointment_events e
            where e.appointment_id = a.id)
  on conflict do nothing;

  -- Oldest first, and only so many: after a year without anybody sending,
  -- the queue holds a year of old news.
  return query
  with waiting as (
    select n.id, n.appointment_id, n.starts_at, n.attempts, n.due_at, n.created_at
      from public.notifications n
     where n.status = 'queued' and n.due_at <= now()
     order by n.due_at, n.created_at
     limit 1000
       for update skip locked
  ),
  judged as (
    select w.id, w.attempts, w.due_at, w.created_at,
      -- What there is no longer any point in sending.
      case
        -- Only while it was on its way out and then failed.
        when exists (
          select 1 from public.notifications newer
           where newer.appointment_id = w.appointment_id
             and newer.created_at > w.created_at) then 'superseded'
        when w.starts_at <= now() or w.created_at < now() - interval '2 days' then 'too_late'
        when coalesce(btrim(c.email), '') = '' then 'no_address'
        -- Anyone can type somebody else's address into the booking form, and
        -- a salon can move an online booking all day long.
        when (
          select count(*)
            from public.notifications told
            join public.appointments theirs on theirs.id = told.appointment_id
           where theirs.customer_id = c.id
             and told.status in ('sending', 'sent', 'simulated')
             and told.claimed_at > now() - interval '1 day') >= 20 then 'too_many'
      end as pointless
      from waiting w
      join public.appointments a on a.id = w.appointment_id
      join public.customers c on c.id = a.customer_id
  ),
  dropped as (
    -- Tried until there was no more time, it has failed, and still says why.
    update public.notifications n
       set status = (case when j.pointless = 'too_late' and j.attempts > 0
                          then 'failed' else 'skipped' end)::public.notification_status,
           problem = case when j.pointless = 'too_late' and j.attempts > 0
                          then coalesce(n.problem, j.pointless) else j.pointless end,
           finished_at = now()
      from judged j
     where j.id = n.id and j.pointless is not null
  ),
  taken as (
    update public.notifications n
       set status = 'sending', claimed_at = now(), attempts = n.attempts + 1
      from (
        select j.id from judged j
         where j.pointless is null
         order by j.due_at, j.created_at
         limit least(greatest(coalesce(p_limit, 0), 0), 100)
      ) next
     where n.id = next.id
    returning n.id, n.appointment_id, n.kind,
      -- 244 random bits, from the same source as every id here.
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') as token
  ),
  linked as (
    insert into private.booking_links (token_hash, appointment_id)
    select private.link_hash(t.token), t.appointment_id from taken t
  )
  select t.id, t.appointment_id, t.kind, c.email, t.token,
         private.booking_details(t.appointment_id)
    from taken t
    join public.appointments a on a.id = t.appointment_id
    join public.customers c on c.id = a.customer_id;
end;
$$;

-- What became of a message that was taken: 'sent', 'simulated', 'failed', or
-- 'retry' for trouble that may pass. That waits longer each time, up to an
-- hour, for as long as claim_notifications sees any point in it.
create function finish_notification(
  p_id       uuid,
  p_outcome  text,
  p_provider text default null,
  p_ref      text default null,
  p_problem  text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  taken public.notifications;
begin
  select * into taken from public.notifications n
   where n.id = p_id and n.status = 'sending' for update;
  if not found then
    raise exception 'not_claimed';
  end if;

  if p_outcome = 'retry' then
    update public.notifications n
       set status = 'queued', claimed_at = null, abandoned = 0,
           provider = p_provider, problem = p_problem,
           due_at = now() + make_interval(mins => least(2 ^ least(taken.attempts, 6), 60)::integer)
     where n.id = p_id;
    return;
  end if;

  update public.notifications n
     set status = p_outcome::public.notification_status,
         finished_at = now(), provider = p_provider, provider_ref = p_ref, problem = p_problem
   where n.id = p_id;
end;
$$;

revoke execute on function claim_notifications(integer) from public, anon, authenticated;
revoke execute on function finish_notification(uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function claim_notifications(integer) to service_role;
grant execute on function finish_notification(uuid, text, text, text, text) to service_role;
