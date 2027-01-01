-- What each salon's plan allows
--
-- Nothing is sold yet: every salon, old or new, is on a free preview without
-- limits. This puts the plan where a payment provider can later change it and
-- a salon can't, and makes the database keep to the one limit the plans have.
--
-- What the plans are called and cost is in src/features/account/plans.ts.

create table subscriptions (
  business_id uuid primary key references businesses (id) on delete cascade,
  plan        text not null default 'preview' check (plan ~ '^[a-z]{1,20}$'),
  -- People on the team at one time; null for as many as they like. Written
  -- down per salon rather than looked up by plan, so that a new price list
  -- never takes away what somebody already has.
  staff_limit integer check (staff_limit > 0),
  started_at  timestamptz not null default now()
);

insert into subscriptions (business_id, started_at)
  select id, created_at from businesses;

alter table subscriptions enable row level security;

create policy "members read their own plan"
  on subscriptions for select
  using (business_id = (select current_business_id()));

-- Changed with the service key or in the SQL editor, never by a salon.
revoke all on subscriptions from anon, authenticated;
grant select on subscriptions to authenticated;

-- However a salon comes into being, its plan comes with it.
create function private.start_subscription()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.subscriptions (business_id) values (new.id);
  return null;
end;
$$;
revoke execute on function private.start_subscription() from public;

create trigger businesses_start_subscription
  after insert on businesses
  for each row execute function private.start_subscription();

-- Only joining the team, or coming back to it, is checked. A salon that is
-- over its limit keeps everyone it has.
create function private.check_staff_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed integer;
begin
  if tg_op = 'UPDATE' and old.is_active and old.business_id = new.business_id then
    return null;
  end if;
  -- Held until the end of the transaction, so that two people being added at
  -- the same moment are counted one after the other.
  select s.staff_limit into allowed
    from public.subscriptions s
   where s.business_id = new.business_id
     for update;
  if (select count(*) from public.staff t
       where t.business_id = new.business_id and t.is_active) > allowed then
    raise exception 'staff_limit_reached';
  end if;
  return null;
end;
$$;
revoke execute on function private.check_staff_limit() from public;

-- After the row is in, so that row-level security has had its say first and
-- nobody can use the answer to learn about another salon's team.
create trigger staff_check_limit
  after insert or update of is_active, business_id on staff
  for each row when (new.is_active)
  execute function private.check_staff_limit();
