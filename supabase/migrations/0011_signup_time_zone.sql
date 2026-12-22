-- Signing up with the salon's own time zone
--
-- A new salon used to start on UTC until somebody found the setting. The app
-- can tell which zone it is being used in, so it now says so when it signs
-- a salon up. Apps that don't yet keep working: the argument is optional.

drop function create_business_with_owner(text, text);

create function create_business_with_owner(
  business_name text,
  owner_name text,
  business_timezone text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_business_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'Profile already exists';
  end if;

  begin
    insert into businesses (name, timezone)
    values (business_name, coalesce(business_timezone, 'UTC'))
    returning id into new_business_id;
  exception when invalid_parameter_value then
    -- A zone this database doesn't know is no reason to turn a salon away.
    -- They choose one in Settings, as everybody did before.
    insert into businesses (name)
    values (business_name)
    returning id into new_business_id;
  end;

  insert into profiles (id, business_id, full_name)
  values (auth.uid(), new_business_id, owner_name);

  return new_business_id;
end;
$$;

revoke execute on function create_business_with_owner(text, text, text) from public, anon;
grant execute on function create_business_with_owner(text, text, text) to authenticated;
