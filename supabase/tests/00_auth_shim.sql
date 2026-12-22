-- TEST-ONLY reproduction of the Supabase platform primitives.
--
-- This file is deliberately *not* a migration. On a real Supabase project
-- the `auth` schema, `auth.uid()`, the `anon`/`authenticated` roles, and the
-- default grants on `public` are provided by the platform. Recreating the
-- minimum here is what lets the RLS suite run the *real* migrations and the
-- *real* policies against real PostgreSQL, instead of asserting against a
-- mock of the boundary under test.
--
-- Nothing below is loaded by the application, and no migration depends on it.
-- It must run before the migrations, because the default privileges it sets
-- only apply to tables created afterwards — exactly as on Supabase.

create schema if not exists auth;

-- Supabase installs extensions here rather than into `public`.
create schema if not exists extensions;

create table auth.users (
  id    uuid primary key default gen_random_uuid(),
  email text unique
);

-- What the sign-in service writes down about who signed in and out.
create table auth.audit_log_entries (
  id         uuid primary key default gen_random_uuid(),
  payload    json,
  created_at timestamptz default now()
);

-- Supabase resolves the caller from the verified JWT, exposed to SQL as a
-- request-scoped setting. Tests set the same setting to "sign in" as a user.
create function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(
    coalesce(
      current_setting('request.jwt.claim.sub', true),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    ),
    ''
  )::uuid
$$;

-- The roles PostgREST switches into. `nologin` matches Supabase: they are
-- assumed via SET ROLE, never connected to directly. `service_role` bypasses
-- RLS there too, which is why the web app never holds its key.
do $$
begin
  create role anon nologin;
exception when duplicate_object then null;
end
$$;

do $$
begin
  create role authenticated nologin;
exception when duplicate_object then null;
end
$$;

do $$
begin
  create role service_role nologin bypassrls;
exception when duplicate_object then null;
end
$$;

grant usage on schema auth       to anon, authenticated, service_role;
grant usage on schema public     to anon, authenticated, service_role;
grant usage on schema extensions to anon, authenticated, service_role;
grant select on auth.users   to authenticated;

-- Supabase grants full table privileges to both roles and relies on RLS —
-- not on GRANT — to decide what each caller may actually touch. Reproducing
-- that is essential: if the roles had no privileges, the assertions below
-- would pass for the wrong reason (permission denied instead of RLS).
alter default privileges in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to anon, authenticated, service_role;

-- Functions too: every function created in `public` is callable by `anon`
-- through the Data API unless a migration revokes it. Without this default,
-- a forgotten revoke would pass here and be exposed in production.
alter default privileges in schema public
  grant all on functions to anon, authenticated, service_role;
