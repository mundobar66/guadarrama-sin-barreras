-- =============================================================================
-- EMULACIÓN MÍNIMA DE SUPABASE — SOLO PARA PRUEBAS (PostgreSQL local o CI)
--
-- NO se aplica nunca en Supabase: allí estos objetos ya existen. Reproduce lo
-- imprescindible para que las migraciones de supabase/migrations funcionen igual:
--   · roles anon, authenticated, service_role (este último con BYPASSRLS)
--   · esquema extensions con pgcrypto
--   · auth.users, auth.uid(), auth.jwt(), auth.role() leyendo request.jwt.claims
--     (igual que PostgREST/GoTrue)
--   · storage.buckets y storage.objects con RLS activado
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end
$$;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

-- auth ------------------------------------------------------------------------
create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;

create table if not exists auth.users (
  id uuid primary key,
  email text
);

create or replace function auth.jwt() returns jsonb
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;

create or replace function auth.role() returns text
language sql stable as $$
  select auth.jwt() ->> 'role'
$$;

grant execute on function auth.jwt(), auth.uid(), auth.role() to anon, authenticated, service_role;

-- Factores MFA (solo las columnas que leen los SQL manuales 07 y 09; GSB-078).
create table if not exists auth.mfa_factors (
  id uuid primary key,
  user_id uuid,
  status text not null,
  factor_type text not null
);

-- storage ---------------------------------------------------------------------
create schema if not exists storage;
grant usage on schema storage to anon, authenticated, service_role;

create table if not exists storage.buckets (
  id text primary key,
  name text not null unique,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text not null,
  owner uuid,
  created_at timestamptz not null default now(),
  unique (bucket_id, name)
);

alter table storage.objects enable row level security;
alter table storage.buckets enable row level security;

-- Supabase concede estos privilegios y delega el control en RLS.
grant all on storage.objects to anon, authenticated, service_role;
grant select on storage.buckets to anon, authenticated, service_role;
grant all on storage.buckets to service_role;
