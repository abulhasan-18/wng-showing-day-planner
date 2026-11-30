-- Showing Day Planner (GTA Real Estate) — Initial Supabase Schema
-- Run this in the Supabase SQL Editor or via Supabase CLI migrations.

create extension if not exists pgcrypto;

-- 1. Cached Open-Meteo 7-day forecasts per GTA city
create table if not exists public.weather_cache (
  city_slug text primary key check (
    city_slug in ('toronto', 'mississauga', 'brampton', 'vaughan', 'oakville', 'milton')
  ),
  city_name text not null,
  latitude double precision not null,
  longitude double precision not null,
  timezone text not null default 'America/Toronto',
  forecast_json jsonb not null,
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null,
  updated_at timestamptz not null default now(),
  constraint weather_cache_expiry_after_fetch check (expires_at >= fetched_at)
);

create index if not exists idx_weather_cache_expires_at
  on public.weather_cache (expires_at);

-- 2. Team planned showings with weather snapshot captured at booking time
create table if not exists public.saved_showings (
  id uuid primary key default gen_random_uuid(),
  city_slug text not null check (
    city_slug in ('toronto', 'mississauga', 'brampton', 'vaughan', 'oakville', 'milton')
  ),
  property_address text not null check (
    char_length(btrim(property_address)) between 3 and 200
  ),
  showing_date date not null,
  time_slot text not null check (
    time_slot in ('10_12', '12_14', '14_16', '16_18')
  ),
  agent_name text not null check (
    char_length(btrim(agent_name)) between 2 and 100
  ),
  booked_rating text not null check (
    booked_rating in ('good', 'fair', 'bad')
  ),
  booked_score integer not null check (
    booked_score between 0 and 100
  ),
  booked_summary text not null check (
    char_length(btrim(booked_summary)) >= 1
  ),
  booked_temp_c numeric(4,1),
  booked_precip_prob integer check (
    booked_precip_prob is null or (booked_precip_prob between 0 and 100)
  ),
  created_at timestamptz not null default now()
);

create index if not exists idx_saved_showings_upcoming
  on public.saved_showings (showing_date asc, time_slot asc, created_at desc);

-- Automatically maintain updated_at on weather_cache updates
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_weather_cache_updated_at on public.weather_cache;
create trigger trg_weather_cache_updated_at
  before update on public.weather_cache
  for each row
  execute function public.set_updated_at();

-- 3. Row-Level Security (RLS)
-- All database reads and writes go exclusively through Next.js server-side
-- Route Handlers using SUPABASE_SERVICE_ROLE_KEY, which never reaches the browser.
-- Direct access from anon/authenticated browser roles is explicitly denied.
alter table public.weather_cache enable row level security;
alter table public.saved_showings enable row level security;

revoke all on table public.weather_cache from anon, authenticated;
revoke all on table public.saved_showings from anon, authenticated;

drop policy if exists "deny_public_weather_cache" on public.weather_cache;
create policy "deny_public_weather_cache"
  on public.weather_cache
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "deny_public_saved_showings" on public.saved_showings;
create policy "deny_public_saved_showings"
  on public.saved_showings
  for all
  to anon, authenticated
  using (false)
  with check (false);
