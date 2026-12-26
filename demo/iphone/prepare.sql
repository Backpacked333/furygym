-- What supabase/postgres has built in and a plain Postgres does not, so the demo dump can be loaded.
do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated', 'service_role', 'postgres', 'supabase_admin', 'supabase_auth_admin', 'dashboard_user', 'authenticator'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I', r); end if;
  end loop;
end $$;
alter role service_role bypassrls;
alter role authenticator login password 'demo' noinherit;
grant anon, authenticated, service_role to authenticator;
drop schema if exists public;
create schema extensions;
create extension pgcrypto schema extensions;
create extension "uuid-ossp" schema extensions;
grant usage on schema extensions to public;
