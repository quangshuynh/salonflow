-- Closing a salon's account
--
-- Asking to close stops online booking at once and starts a wait of thirty
-- days. Until it is over everything stays as it was and anybody in the salon
-- can call it off. After that delete_closed_accounts() removes the salon,
-- everything in it and the accounts of the people who signed in to it.
--
-- Nothing runs that function by itself. Deleting is for whoever operates
-- SalonFlow to start or to schedule: docs/accounts.md.

create table account_closures (
  business_id  uuid primary key references businesses (id) on delete cascade,
  requested_at timestamptz not null default now(),
  delete_after timestamptz not null
);

alter table account_closures enable row level security;

create policy "members read whether their salon is closing"
  on account_closures for select
  using (business_id = (select current_business_id()));

-- Written by the functions below, so that the wait can't be cut short.
revoke all on account_closures from anon, authenticated;
grant select on account_closures to authenticated;

-- Starts the wait and says when it ends. The name is typed to show that they
-- mean it, and that it is this salon they mean.
create function close_account(p_name text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  salon public.businesses%rowtype;
begin
  select * into salon from public.businesses
   where id = public.current_business_id() for update;
  if not found then
    raise exception 'no_salon';
  end if;
  if lower(btrim(p_name)) is distinct from lower(btrim(salon.name)) then
    raise exception 'wrong_name';
  end if;

  update public.businesses set online_booking_enabled = false where id = salon.id;
  insert into public.account_closures (business_id, delete_after)
    values (salon.id, now() + interval '30 days')
    on conflict (business_id) do nothing;
  return (select c.delete_after from public.account_closures c where c.business_id = salon.id);
end;
$$;

-- Calls it off. Online booking stays off until somebody turns it on again.
create function keep_account()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.account_closures where business_id = public.current_business_id();
$$;

-- Bookings can be made further ahead than the salon will exist.
create function private.check_not_closing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.account_closures c where c.business_id = new.id) then
    raise exception 'account_closing';
  end if;
  return new;
end;
$$;
revoke execute on function private.check_not_closing() from public;

create trigger businesses_check_not_closing
  before update of online_booking_enabled on businesses
  for each row when (new.online_booking_enabled)
  execute function private.check_not_closing();

-- Deletes every salon whose wait is over, and says how many that was.
-- There is no way back from it other than a backup.
create function delete_closed_accounts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  salon  uuid;
  people uuid[];
  gone   integer := 0;
begin
  for salon in
    select c.business_id from public.account_closures c
     where c.delete_after <= now()
       for update skip locked
  loop
    select array_agg(p.id) into people from public.profiles p where p.business_id = salon;
    -- Everything else belongs to one or the other, and goes with it.
    delete from public.businesses where id = salon;
    delete from auth.users where id = any (people);
    -- The sign-in service writes names and addresses into a log of its own.
    delete from auth.audit_log_entries where (payload ->> 'actor_id') = any (people::text[]);
    gone := gone + 1;
  end loop;
  return gone;
end;
$$;

revoke execute on function close_account(text) from public, anon;
revoke execute on function keep_account() from public, anon;
revoke execute on function delete_closed_accounts() from public, anon, authenticated;
grant execute on function close_account(text) to authenticated;
grant execute on function keep_account() to authenticated;
grant execute on function delete_closed_accounts() to service_role;
