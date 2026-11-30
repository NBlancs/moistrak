-- =============================================================================
-- MOISTRAK core schema
--
-- One ESP32 controller (device) per user, several soil-sensor zones per device,
-- a time series of readings, watering history and in-app notifications.
-- Everything in `public` is reachable through the Data API, so every table has
-- RLS and only the `authenticated` role gets (column-scoped) privileges.
-- Server-side logic that must not be callable from the API lives in `private`.
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Same rule as the firmware (mobile/src/services/mock/device-logic.ts):
-- warm soil dries faster, so water a little earlier (+5% at 30 °C, +10% at 35 °C).
create or replace function private.effective_threshold(p_base integer, p_temperature numeric, p_dynamic boolean)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when not p_dynamic then p_base
    else least(90, p_base + case when p_temperature >= 35 then 10 when p_temperature >= 30 then 5 else 0 end)
  end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  dynamic_threshold boolean not null default true,
  default_threshold smallint not null default 40 check (default_threshold between 10 and 80),
  notify_irrigation boolean not null default true,
  notify_low_moisture boolean not null default true,
  notify_high_temperature boolean not null default true,
  notify_connectivity boolean not null default true,
  updated_at timestamptz not null default now()
);

-- The ESP32 controller. `online`/`last_seen_at`/`wifi_*` are reported by the device.
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null default 'ESP32 Controller',
  firmware_version text not null default 'v1.0.3',
  ip_address inet,
  wifi_ssid text,
  wifi_rssi smallint,
  timezone text not null default 'Asia/Singapore',
  online boolean not null default true,
  last_seen_at timestamptz,
  -- true while the virtual ESP32 (private.sim_tick) drives this device.
  simulated boolean not null default true,
  -- "Simulate Wi-Fi loss" demo switch in the app's Settings.
  demo_offline boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A soil sensor + pump pair. Reading columns hold the latest values reported by the device.
create table public.zones (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  position smallint not null check (position > 0),
  label text generated always as ('Zone ' || position::text) stored,
  name text not null check (char_length(name) between 1 and 60),
  plant text not null check (char_length(plant) between 1 and 60),
  image text not null check (image in ('mango', 'lemon', 'seedlings', 'strawberry')),
  sensor_channel smallint not null check (sensor_channel between 1 and 8),
  moisture numeric(4, 1) not null check (moisture between 0 and 100),
  temperature numeric(4, 1) not null,
  last_reading_at timestamptz not null default now(),
  base_threshold smallint not null check (base_threshold between 10 and 80),
  effective_threshold smallint not null,
  pump_state text not null default 'idle' check (pump_state in ('running', 'idle')),
  pump_since timestamptz,
  last_watered_at timestamptz,
  water_used_today_l numeric(7, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint zones_device_channel_key unique (device_id, sensor_channel),
  constraint zones_device_position_key unique (device_id, position)
);
create index zones_user_id_idx on public.zones (user_id, position);

-- Logged once a minute per zone (every 5 min for back-filled history).
create table public.sensor_readings (
  id bigint generated always as identity primary key,
  zone_id uuid not null references public.zones (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  recorded_at timestamptz not null,
  moisture numeric(4, 1) not null,
  temperature numeric(4, 1) not null
);
create index sensor_readings_zone_time_idx on public.sensor_readings (zone_id, recorded_at desc);
create index sensor_readings_user_time_idx on public.sensor_readings (user_id, recorded_at desc);

create table public.watering_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  zone_id uuid not null references public.zones (id) on delete cascade,
  -- Sequential per user, shown as "ID:n". Assigned by trigger.
  record_no integer not null,
  zone_name text not null,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  duration_sec integer not null check (duration_sec >= 0),
  water_used_l numeric(6, 2) not null check (water_used_l >= 0),
  moisture_before smallint not null,
  moisture_after smallint not null,
  created_at timestamptz not null default now(),
  constraint watering_events_user_record_key unique (user_id, record_no),
  constraint watering_events_time_check check (ended_at >= started_at)
);
create index watering_events_user_ended_idx on public.watering_events (user_id, ended_at desc);
create index watering_events_zone_idx on public.watering_events (zone_id);

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  zone_id uuid references public.zones (id) on delete set null,
  kind text not null check (kind in (
    'irrigation_started', 'irrigation_completed', 'low_moisture', 'high_temperature',
    'device_offline', 'device_online', 'threshold_updated'
  )),
  title text not null,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index notifications_zone_idx on public.notifications (zone_id);

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();
create trigger user_settings_touch before update on public.user_settings
  for each row execute function private.touch_updated_at();
create trigger devices_touch before update on public.devices
  for each row execute function private.touch_updated_at();

-- Last reading of each hour for the past 6 hours (the app's trend bars).
create view public.zone_trends
with (security_invoker = true)
as
select distinct on (r.zone_id, date_trunc('hour', r.recorded_at))
  r.zone_id,
  date_trunc('hour', r.recorded_at) as bucket,
  r.moisture
from public.sensor_readings r
where r.recorded_at >= date_trunc('hour', now()) - interval '5 hours'
order by r.zone_id, date_trunc('hour', r.recorded_at), r.recorded_at desc;

-- ---------------------------------------------------------------------------
-- Row Level Security: users only ever see and change their own garden.
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.devices enable row level security;
alter table public.zones enable row level security;
alter table public.sensor_readings enable row level security;
alter table public.watering_events enable row level security;
alter table public.notifications enable row level security;

create policy "Users read their profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "Users update their profile" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Users read their settings" on public.user_settings
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users update their settings" on public.user_settings
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users read their device" on public.devices
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users update their device" on public.devices
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users read their zones" on public.zones
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users add zones to their device" on public.zones
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.devices d
      where d.id = device_id and d.user_id = (select auth.uid())
    )
  );
create policy "Users update their zones" on public.zones
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users read their readings" on public.sensor_readings
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "Users read their watering history" on public.watering_events
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "Users read their notifications" on public.notifications
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users mark their notifications read" on public.notifications
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Data API privileges. Start from nothing, then grant exactly what the app needs;
-- device-reported columns (readings, pump state, …) are never client-writable.
-- ---------------------------------------------------------------------------

revoke all on table
  public.profiles, public.user_settings, public.devices, public.zones,
  public.sensor_readings, public.watering_events, public.notifications, public.zone_trends
from public, anon, authenticated;

grant select on table
  public.profiles, public.user_settings, public.devices, public.zones,
  public.sensor_readings, public.watering_events, public.notifications, public.zone_trends
to authenticated;

grant update (name) on public.profiles to authenticated;
grant update (
  dynamic_threshold, default_threshold,
  notify_irrigation, notify_low_moisture, notify_high_temperature, notify_connectivity
) on public.user_settings to authenticated;
grant update (demo_offline) on public.devices to authenticated;
grant insert (device_id, user_id, name, plant, image, sensor_channel, base_threshold) on public.zones to authenticated;
grant update (name, plant, image, base_threshold) on public.zones to authenticated;
grant update (read_at) on public.notifications to authenticated;

revoke execute on function private.touch_updated_at() from public, anon, authenticated;
revoke execute on function private.effective_threshold(integer, numeric, boolean) from public, anon, authenticated;
