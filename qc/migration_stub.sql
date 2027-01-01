-- Disposable-CI stub so migrations.sql can be validated on a plain
-- PostgreSQL service container (no Supabase, no production, no secrets).
-- Creates only what the migration references: auth schema + auth.users,
-- auth.uid(), and the anon/authenticated/service_role roles.
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text
);
create or replace function auth.uid() returns uuid
  language sql stable as $$ select null::uuid $$;
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end
$$;
create extension if not exists pgcrypto;
