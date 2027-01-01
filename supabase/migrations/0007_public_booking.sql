-- Public booking: what someone without an account can see and do.
--
-- `anon` still has no access to any table. It gets six functions, each of
-- which returns only what a booking page shows and does only what a customer
-- may do. They run with the owner's rights, so every one of them has to be
-- read as a security boundary:
--
--   get_booking_page       a salon's page: services, staff, hours, contact
--   get_booking_schedule   when people work and when they are busy, no reasons
--   create_booking         books a time, after checking all of it again
--   get_booking            one booking, for whoever holds its link
--   cancel_booking         …and what they can do to it
--   reschedule_booking
--
-- Expected refusals are raised as a bare code ('slot_unavailable',
-- 'too_late', …) that the app turns into words. Raising, rather than
-- returning an error value, also undoes anything the call had written.

-- ── Links ────────────────────────────────────────────────────────────────
-- The customer's browser makes up a long random token before it books. That
-- one value does two jobs: sent twice it identifies a repeat of the same
-- submission, and afterwards it is the only key to the booking. Only a hash
-- is kept, so reading this table doesn't let anyone open a booking.

create table private.booking_links (
  token_hash     bytea primary key,
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  created_at     timestamptz not null default now()
);

create index booking_links_appointment_idx on private.booking_links (appointment_id);

-- Null for anything too short to be unguessable (32 bytes in base64url is 43
-- characters), so a caller can't choose a weak key by mistake.
create function private.link_hash(token text)
returns bytea
language sql
immutable
set search_path = ''
as $$
  select case
    when token ~ '^[A-Za-z0-9_-]{43,128}$' then sha256(convert_to(token, 'UTF8'))
  end
$$;

-- A month after the visit there is nothing left to do with a link, so it
-- stops working instead of revealing a name for as long as an email survives.
create function private.booking_for_link(token text)
returns uuid
language sql
stable
set search_path = ''
as $$
  select a.id
    from private.booking_links l
    join public.appointments a on a.id = l.appointment_id
   where l.token_hash = private.link_hash(token)
     and a.ends_at > now() - interval '30 days'
$$;

-- ── The schedule ─────────────────────────────────────────────────────────

-- When each person works, whichever hours they follow.
create view private.working_hours as
  select s.business_id, s.id as staff_id, h.weekday, h.starts_min, h.ends_min
    from public.staff s
    join public.business_hours h on h.business_id = s.business_id
   where s.follows_business_hours
  union all
  select s.business_id, s.id, h.weekday, h.starts_min, h.ends_min
    from public.staff s
    join public.staff_hours h on h.staff_id = s.id
   where not s.follows_business_hours;

-- The instant a wall-clock minute refers to on a given date. Matches
-- zonedToInstant() in src/lib/time.ts, clock changes included.
create function private.local_instant(day date, minutes integer, tz text)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (day + make_interval(mins => minutes)) at time zone tz
$$;

-- Whether one person can take an appointment. Same rules, in the same order,
-- as checkStaffTime() in src/features/scheduling/availability.ts, which
-- decides what to offer; this decides what to accept.
create function private.staff_can_take(
  target_staff_id uuid,
  tz text,
  starts timestamptz,
  ends timestamptz,
  buffer_before integer,
  buffer_after integer,
  ignored_appointment_id uuid default null
)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  -- Working hours never cross midnight, so the start date decides the day.
  day date := (starts at time zone tz)::date;
  dow integer := extract(dow from day);
  occupied tstzrange := tstzrange(
    starts - make_interval(mins => buffer_before),
    ends + make_interval(mins => buffer_after), '[)');
begin
  return exists (
      select 1 from private.working_hours h
       where h.staff_id = target_staff_id
         and h.weekday = dow
         and private.local_instant(day, h.starts_min, tz) <= starts
         and private.local_instant(day, h.ends_min, tz) >= ends)
    and not exists (
      select 1 from public.staff_breaks b
       where b.staff_id = target_staff_id
         and b.weekday = dow
         and private.local_instant(day, b.starts_min, tz) < ends
         and private.local_instant(day, b.ends_min, tz) > starts)
    and not exists (
      select 1 from public.staff_time_off t
       where t.staff_id = target_staff_id
         and tstzrange(t.starts_at, t.ends_at, '[)') && occupied)
    and not exists (
      select 1 from public.appointments a
       where a.staff_id = target_staff_id
         and a.status in ('pending', 'confirmed')
         and a.id is distinct from ignored_appointment_id
         and a.busy && occupied);
end;
$$;

-- Whether customers may ask for this start time at all, whoever is working.
create function private.start_is_bookable(salon public.businesses, starts timestamptz)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  wall timestamp := starts at time zone salon.timezone;
  day date := wall::date;
  minutes integer := extract(hour from wall) * 60 + extract(minute from wall);
begin
  return starts is not null
    and minutes % salon.booking_interval_min = 0
    -- Also refuses stray seconds, and the first pass of an hour that the
    -- clocks repeat: the page only ever offers one of the two.
    and private.local_instant(day, minutes, salon.timezone) = starts
    and starts >= now() + make_interval(mins => salon.booking_min_notice_min)
    and day <= (now() at time zone salon.timezone)::date + salon.booking_max_advance_days
    and not exists (
      select 1 from public.business_closures c
       where c.business_id = salon.id
         and day between c.starts_on and c.ends_on);
end;
$$;

-- People who could take the appointment, best choice first: whoever has the
-- least booked that day, so "any professional" shares the work out.
create function private.booking_candidates(
  salon public.businesses,
  target_service_id uuid,
  target_staff_id uuid,
  starts timestamptz
)
returns table (staff_id uuid)
language sql
stable
set search_path = ''
as $$
  select s.id
    from public.staff s
    join public.staff_services o on o.staff_id = s.id and o.service_id = target_service_id
   cross join lateral (
     select (starts at time zone salon.timezone)::date as today
   ) d
   where s.business_id = salon.id
     and s.is_active
     and s.online_booking
     and (target_staff_id is null or s.id = target_staff_id)
   order by (
     select coalesce(sum(a.ends_at - a.starts_at), interval '0')
       from public.appointments a
      where a.staff_id = s.id
        and a.status in ('pending', 'confirmed', 'completed')
        and a.starts_at >= private.local_instant(d.today, 0, salon.timezone)
        and a.starts_at < private.local_instant(d.today + 1, 0, salon.timezone)
   ), s.created_at, s.id
$$;

-- ── What a customer sees of a booking ────────────────────────────────────

create function private.booking_details(target_appointment_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'status', a.status,
    'starts_at', a.starts_at,
    'ends_at', a.ends_at,
    'price_cents', a.price_cents,
    'contact_name', coalesce(a.contact_name, c.name),
    'staff_requested', coalesce(a.staff_requested, true),
    'service', jsonb_build_object('id', v.id, 'name', v.name),
    'staff', jsonb_build_object('id', s.id, 'name', s.name),
    'change_deadline', deadline.at,
    -- An unanswered request can be withdrawn at any time; the salon hasn't
    -- committed to it yet.
    'can_change',
      a.starts_at > now()
      and (a.status = 'pending' or (a.status = 'confirmed' and now() <= deadline.at)),
    -- Who called it off. A request that was turned down is neither.
    'cancellation', case when a.status = 'cancelled' then coalesce((
      select case
               when e.actor = 'customer' then 'customer'
               when e.from_status = 'pending' then 'declined'
               else 'salon'
             end
        from public.appointment_events e
       where e.appointment_id = a.id and e.kind = 'status' and e.to_status = 'cancelled'
       order by e.id desc
       limit 1), 'salon') end,
    'salon', jsonb_build_object(
      'slug', b.slug, 'name', b.name, 'brand_color', b.brand_color,
      'email', b.email, 'phone', b.phone, 'address', b.address,
      'timezone', b.timezone,
      'change_notice_min', b.booking_change_notice_min,
      'max_advance_days', b.booking_max_advance_days,
      'accepting_bookings', b.online_booking_enabled
    )
  )
  from public.appointments a
  join public.businesses b on b.id = a.business_id
  join public.customers c on c.id = a.customer_id
  join public.services v on v.id = a.service_id
  join public.staff s on s.id = a.staff_id
  cross join lateral (
    select a.starts_at - make_interval(mins => b.booking_change_notice_min) as at
  ) deadline
  where a.id = target_appointment_id
$$;

-- ═════════════════════════════════════════════════════════════════════════
-- Callable by anyone
-- ═════════════════════════════════════════════════════════════════════════

-- Null for a salon that doesn't exist or hasn't switched online booking on,
-- so the two can't be told apart. Its own members can look at it early.
create function get_booking_page(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'slug', b.slug,
    'name', b.name,
    'about', b.about,
    'brand_color', b.brand_color,
    'email', b.email,
    'phone', b.phone,
    'address', b.address,
    'timezone', b.timezone,
    'accepting_bookings', b.online_booking_enabled,
    'auto_confirm', b.booking_auto_confirm,
    'max_advance_days', b.booking_max_advance_days,
    'change_notice_min', b.booking_change_notice_min,
    'hours', coalesce((
      select jsonb_agg(jsonb_build_object(
               'weekday', h.weekday, 'starts_min', h.starts_min, 'ends_min', h.ends_min)
             order by h.weekday, h.starts_min)
        from public.business_hours h
       where h.business_id = b.id), '[]'),
    'closures', coalesce((
      select jsonb_agg(jsonb_build_object(
               'starts_on', c.starts_on, 'ends_on', c.ends_on, 'reason', c.reason)
             order by c.starts_on)
        from public.business_closures c
       where c.business_id = b.id
         and c.ends_on >= (now() at time zone b.timezone)::date
         and c.starts_on <= (now() at time zone b.timezone)::date + b.booking_max_advance_days), '[]'),
    -- Only what somebody bookable can actually do, so nobody picks a service
    -- and finds an empty calendar behind it.
    'services', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', v.id, 'name', v.name, 'category', v.category,
               'description', v.description,
               'duration_min', v.duration_min, 'price_cents', v.price_cents)
             order by v.category, v.name)
        from public.services v
       where v.business_id = b.id and v.is_active and v.online_booking
         and exists (
           select 1 from public.staff_services o join public.staff s on s.id = o.staff_id
            where o.service_id = v.id and s.is_active and s.online_booking)), '[]'),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'name', s.name, 'role', s.role, 'service_ids', offered.ids)
             order by s.name)
        from public.staff s
        cross join lateral (
          select jsonb_agg(v.id) as ids
            from public.staff_services o join public.services v on v.id = o.service_id
           where o.staff_id = s.id and v.is_active and v.online_booking
        ) offered
       where s.business_id = b.id and s.is_active and s.online_booking
         and offered.ids is not null), '[]')
  )
  from public.businesses b
  where b.slug = p_slug
    and (b.online_booking_enabled or b.id = public.current_business_id())
$$;

-- Everything needed to work out which times to offer for one service. Leave
-- and appointments come back as one merged list of busy stretches: enough to
-- avoid them, not enough to tell which is which or how many there are.
--
-- With the link to an existing booking, answers the question "where else
-- could this go": the booking's own time counts as free.
--
-- Whatever dates are asked for, the answer keeps to the ones a customer can
-- book: how busy people were last year is nobody's business.
create function get_booking_schedule(
  p_slug text,
  p_service_id uuid,
  p_from date,
  p_days integer,
  p_token text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  salon public.businesses;
  booking public.appointments;
  timing jsonb;
  today date;
  first_day date;
  last_day date;
  span tstzrange;
begin
  select * into salon from public.businesses b
   where b.slug = p_slug
     and (b.online_booking_enabled or b.id = public.current_business_id());
  if not found then return null; end if;

  if p_token is not null then
    select * into booking from public.appointments a
     where a.id = private.booking_for_link(p_token)
       and a.business_id = salon.id and a.service_id = p_service_id;
    if not found then return null; end if;
    timing := jsonb_build_object(
      'duration_min', extract(epoch from booking.ends_at - booking.starts_at) / 60,
      'buffer_before_min', booking.buffer_before_min,
      'buffer_after_min', booking.buffer_after_min);
  else
    select jsonb_build_object(
             'duration_min', v.duration_min,
             'buffer_before_min', v.buffer_before_min,
             'buffer_after_min', v.buffer_after_min)
      into timing
      from public.services v
     where v.id = p_service_id and v.business_id = salon.id
       and v.is_active and v.online_booking;
    if not found then return null; end if;
  end if;

  today := (now() at time zone salon.timezone)::date;
  last_day := today + salon.booking_max_advance_days;
  first_day := least(greatest(p_from, today), last_day);
  last_day := least(first_day + least(greatest(p_days, 1), 62) - 1, last_day);
  -- A day either side, so nothing that reaches into the range is missed.
  span := tstzrange(
    private.local_instant(first_day - 1, 0, salon.timezone),
    private.local_instant(last_day + 2, 0, salon.timezone), '[)');

  return jsonb_build_object(
    'timezone', salon.timezone,
    'interval_min', salon.booking_interval_min,
    'min_notice_min', salon.booking_min_notice_min,
    'max_advance_days', salon.booking_max_advance_days,
    'service', timing,
    -- When it is noon there on each of these days, going by the clock rules
    -- this database knows. Governments change them, and the app has its own
    -- copy: where the two differ, its times would be an hour off from what
    -- create_booking accepts.
    'noons', (
      select jsonb_agg(private.local_instant(d::date, 720, salon.timezone) order by d)
        from generate_series(first_day, last_day, interval '1 day') d),
    'closures', coalesce((
      select jsonb_agg(jsonb_build_object(
               'starts_on', c.starts_on, 'ends_on', c.ends_on, 'reason', c.reason))
        from public.business_closures c
       where c.business_id = salon.id
         and c.starts_on <= last_day and c.ends_on >= first_day), '[]'),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'hours', coalesce((
          select jsonb_agg(jsonb_build_object(
                   'weekday', h.weekday, 'starts_min', h.starts_min, 'ends_min', h.ends_min))
            from private.working_hours h where h.staff_id = s.id), '[]'),
        'breaks', coalesce((
          select jsonb_agg(jsonb_build_object(
                   'weekday', r.weekday, 'starts_min', r.starts_min, 'ends_min', r.ends_min))
            from public.staff_breaks r where r.staff_id = s.id), '[]'),
        'busy', coalesce((
          select jsonb_agg(jsonb_build_array(lower(stretch), upper(stretch)) order by stretch)
            from unnest((
              select range_agg(taken) from (
                select a.busy as taken
                  from public.appointments a
                 where a.staff_id = s.id
                   and a.status in ('pending', 'confirmed')
                   and a.id is distinct from booking.id
                   and a.busy && span
                union all
                select tstzrange(t.starts_at, t.ends_at, '[)')
                  from public.staff_time_off t
                 where t.staff_id = s.id
                   and tstzrange(t.starts_at, t.ends_at, '[)') && span
              ) as occupied
            )) as stretch), '[]')
      ))
        from public.staff s
        join public.staff_services o on o.staff_id = s.id and o.service_id = p_service_id
       where s.business_id = salon.id and s.is_active and s.online_booking), '[]')
  );
end;
$$;

create function create_booking(
  p_slug text,
  p_service_id uuid,
  -- Null for anyone who is available.
  p_staff_id uuid,
  p_starts_at timestamptz,
  p_name text,
  p_email text,
  p_phone text,
  p_note text,
  -- What the customer was shown. If the salon has repriced the service since,
  -- they get to see the new price before agreeing to it.
  p_price_cents integer,
  p_token text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  hash bytea := private.link_hash(p_token);
  salon public.businesses;
  offered public.services;
  contact_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  contact_email text := btrim(coalesce(p_email, ''));
  contact_phone text := btrim(coalesce(p_phone, ''));
  contact_note text := nullif(btrim(coalesce(p_note, '')), '');
  existing_id uuid;
  target_customer_id uuid;
  ends timestamptz;
  candidate uuid;
  new_id uuid;
begin
  if hash is null then
    raise exception 'invalid_link' using errcode = '22023';
  end if;
  perform set_config('salonflow.actor', 'customer', true);

  -- A double click, or a retry after a lost response, carries the same token.
  -- Let the first one finish, then give its booking back: here, and for as
  -- long as its link would open it.
  perform pg_advisory_xact_lock(hashtextextended('booking:' || p_token, 0));
  if exists (select 1 from private.booking_links l where l.token_hash = hash) then
    select a.id into existing_id
      from public.appointments a
      join public.businesses b on b.id = a.business_id
     where a.id = private.booking_for_link(p_token) and b.slug = p_slug;
    if not found then
      raise exception 'invalid_link' using errcode = '22023';
    end if;
    return private.booking_details(existing_id);
  end if;

  select * into salon from public.businesses b
   where b.slug = p_slug and b.online_booking_enabled;
  if not found then
    raise exception 'booking_closed';
  end if;

  select * into offered from public.services v
   where v.id = p_service_id and v.business_id = salon.id
     and v.is_active and v.online_booking;
  if not found then
    raise exception 'service_unavailable';
  end if;
  if p_price_cents is distinct from offered.price_cents then
    raise exception 'price_changed';
  end if;

  -- The form explains these properly; this is for whoever skips the form.
  if char_length(contact_name) not between 1 and 100
     or char_length(contact_email) > 254
     or contact_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
     or contact_phone !~ '^[0-9+(). -]{7,30}( x[0-9]{1,6})?$'
     or char_length(regexp_replace(split_part(contact_phone, 'x', 1), '\D', '', 'g')) < 7
     or char_length(contact_note) > 500 then
    raise exception 'invalid_contact' using errcode = '22023';
  end if;

  if not private.start_is_bookable(salon, p_starts_at) then
    raise exception 'slot_unavailable';
  end if;
  ends := p_starts_at + make_interval(mins => offered.duration_min);

  -- ── Who it is for ──
  -- Matched by email within this salon. An existing record is never changed
  -- from here: anyone can type anyone's address into a public form. What was
  -- typed is stored with the appointment, where staff can see it.
  perform pg_advisory_xact_lock(
    hashtextextended('customer:' || salon.id || ':' || lower(contact_email), 0));
  select c.id into target_customer_id
    from public.customers c
   where c.business_id = salon.id and lower(c.email) = lower(contact_email)
   order by (lower(c.name) = lower(contact_name)) desc, c.created_at, c.id
   limit 1;

  -- ── Brakes ──
  -- Not a replacement for rate limiting at the edge, but this is a write
  -- anyone on the internet can make, and it takes up real people's time.
  if (select count(*) from public.appointments a
       where a.business_id = salon.id and a.customer_id = target_customer_id
         and a.source = 'online' and a.status in ('pending', 'confirmed')
         and a.starts_at > now()) >= 5
     or (select count(*) from public.appointments a
          where a.business_id = salon.id and a.source = 'online'
            and a.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'too_many_bookings';
  end if;

  if target_customer_id is null then
    insert into public.customers (business_id, name, email, phone)
    values (salon.id, contact_name, contact_email, contact_phone)
    returning id into target_customer_id;
  end if;

  -- ── The time itself ──
  for candidate in
    select c.staff_id
      from private.booking_candidates(salon, offered.id, p_staff_id, p_starts_at) c
  loop
    continue when not private.staff_can_take(
      candidate, salon.timezone, p_starts_at, ends,
      offered.buffer_before_min, offered.buffer_after_min);
    begin
      insert into public.appointments
        (business_id, customer_id, staff_id, service_id, starts_at, ends_at,
         status, price_cents, source, staff_requested,
         contact_name, contact_phone, customer_note)
      values
        (salon.id, target_customer_id, candidate, offered.id, p_starts_at, ends,
         case when salon.booking_auto_confirm then 'confirmed' else 'pending' end
           ::public.appointment_status,
         offered.price_cents, 'online', p_staff_id is not null,
         contact_name, contact_phone, contact_note)
      returning id into new_id;
      exit;
    exception when exclusion_violation then
      -- Somebody else got there between the check and the write. If the
      -- customer doesn't mind who they see, the next person may still be free.
      null;
    end;
  end loop;

  if new_id is null then
    raise exception 'slot_unavailable';
  end if;

  insert into private.booking_links (token_hash, appointment_id) values (hash, new_id);
  return private.booking_details(new_id);
end;
$$;

create function get_booking(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.booking_details(private.booking_for_link(p_token))
$$;

-- Locks the booking behind a link, after checking that its holder may still
-- change it.
create function private.claim_booking(token text)
returns public.appointments
language plpgsql
set search_path = ''
as $$
declare
  booking public.appointments;
  notice integer;
begin
  select a.* into booking from public.appointments a
   where a.id = private.booking_for_link(token)
     for update;
  if not found then
    raise exception 'booking_not_found';
  end if;

  if booking.status not in ('pending', 'confirmed') or booking.starts_at <= now() then
    raise exception 'not_changeable';
  end if;

  select b.booking_change_notice_min into notice
    from public.businesses b where b.id = booking.business_id;
  if booking.status = 'confirmed'
     and now() > booking.starts_at - make_interval(mins => notice) then
    raise exception 'too_late';
  end if;

  return booking;
end;
$$;

create function cancel_booking(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking_id uuid := private.booking_for_link(p_token);
  booking public.appointments;
begin
  perform set_config('salonflow.actor', 'customer', true);

  if (select a.status from public.appointments a where a.id = booking_id) = 'cancelled' then
    return private.booking_details(booking_id);
  end if;

  booking := private.claim_booking(p_token);
  update public.appointments set status = 'cancelled' where id = booking.id;
  return private.booking_details(booking.id);
end;
$$;

-- The service, length, and price stay as they were booked. Only the time and
-- the person can change.
create function reschedule_booking(
  p_token text,
  p_starts_at timestamptz,
  -- Null for anyone who is available.
  p_staff_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking public.appointments := private.claim_booking(p_token);
  salon public.businesses;
  ends timestamptz := p_starts_at + (booking.ends_at - booking.starts_at);
  candidate uuid;
begin
  perform set_config('salonflow.actor', 'customer', true);

  select * into salon from public.businesses b where b.id = booking.business_id;
  if not salon.online_booking_enabled then
    raise exception 'booking_closed';
  end if;

  if booking.starts_at = p_starts_at
     and (p_staff_id is null or p_staff_id = booking.staff_id) then
    return private.booking_details(booking.id);
  end if;

  -- Each move goes into the salon's records and out to the customer.
  if (select count(*) from public.appointment_events e
       where e.appointment_id = booking.id and e.kind = 'moved' and e.actor = 'customer'
         and e.created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_many_changes';
  end if;

  if not private.start_is_bookable(salon, p_starts_at) then
    raise exception 'slot_unavailable';
  end if;

  for candidate in
    select c.staff_id
      from private.booking_candidates(salon, booking.service_id, p_staff_id, p_starts_at)
           with ordinality as c (staff_id, place)
     -- Not minding who it is doesn't mean wanting somebody else.
     order by c.staff_id <> booking.staff_id, c.place
  loop
    continue when not private.staff_can_take(
      candidate, salon.timezone, p_starts_at, ends,
      booking.buffer_before_min, booking.buffer_after_min, booking.id);
    begin
      update public.appointments
         set starts_at = p_starts_at,
             ends_at = ends,
             staff_id = candidate,
             staff_requested = p_staff_id is not null,
             overlap_allowed = false,
             status = case when salon.booking_auto_confirm then status else 'pending' end
       where id = booking.id;
      return private.booking_details(booking.id);
    exception when exclusion_violation then
      null;
    end;
  end loop;

  raise exception 'slot_unavailable';
end;
$$;

-- ── Who may call what ────────────────────────────────────────────────────
-- Nothing in `private` is reachable: no API role can use the schema. Taking
-- execute away as well keeps that true if usage is ever granted.

revoke execute on all functions in schema private from public;

revoke execute on function get_booking_page(text) from public;
revoke execute on function get_booking_schedule(text, uuid, date, integer, text) from public;
revoke execute on function create_booking(
  text, uuid, uuid, timestamptz, text, text, text, text, integer, text) from public;
revoke execute on function get_booking(text) from public;
revoke execute on function cancel_booking(text) from public;
revoke execute on function reschedule_booking(text, timestamptz, uuid) from public;

grant execute on function get_booking_page(text) to anon, authenticated;
grant execute on function get_booking_schedule(text, uuid, date, integer, text) to anon, authenticated;
grant execute on function create_booking(
  text, uuid, uuid, timestamptz, text, text, text, text, integer, text) to anon, authenticated;
grant execute on function get_booking(text) to anon, authenticated;
grant execute on function cancel_booking(text) to anon, authenticated;
grant execute on function reschedule_booking(text, timestamptz, uuid) to anon, authenticated;
