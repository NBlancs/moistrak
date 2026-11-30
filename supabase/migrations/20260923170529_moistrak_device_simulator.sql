-- =============================================================================
-- Virtual ESP32
--
-- Until the real sensors are wired up, this stands in for the firmware: it models
-- soil moisture and temperature per zone, applies the same threshold-controlled
-- irrigation the ESP32 will run, and "reports" readings, watering events and
-- notifications into the public tables exactly like the device bridge would.
--
-- private.sim_tick() is driven by pg_cron (see the cron migration) every 5 s.
-- While a device is "offline" (demo switch) it keeps irrigating but buffers its
-- records in private.sim_outbox, then syncs them when the connection returns.
-- To hand a device over to real hardware: update public.devices set simulated = false.
-- =============================================================================

-- Simulation clock + connectivity per device.
create table private.sim_devices (
  device_id uuid primary key references public.devices (id) on delete cascade,
  -- The instant this device has been simulated up to.
  simulated_at timestamptz not null default now(),
  offline_since timestamptz
);

-- The device's own view of each zone (kept even while it can't report).
create table private.sim_zones (
  zone_id uuid primary key references public.zones (id) on delete cascade,
  device_id uuid not null references public.devices (id) on delete cascade,
  moisture double precision not null,              -- true soil moisture (%)
  temp_base double precision not null,             -- daily mean soil temperature (°C)
  temp_amplitude double precision not null,        -- half the day/night swing (°C)
  temp_drift double precision not null default 0,  -- slow weather-like wander (°C)
  dry_rate double precision not null,              -- % lost per minute at 25 °C
  rise_rate double precision not null,             -- % gained per minute while pumping
  flow_lpm double precision not null,              -- pump flow (L/min)
  pump_running boolean not null default false,
  pump_changed_at timestamptz,
  pump_started_at timestamptz,
  moisture_at_start double precision,
  last_watered_at timestamptz,
  water_today_l double precision not null default 0,
  water_day date,
  heat_bonus smallint not null default 0,
  last_heat_alert_at timestamptz,
  last_low_alert_at timestamptz,
  last_logged_at timestamptz
);
create index sim_zones_device_idx on private.sim_zones (device_id);

-- Records the device could not deliver while offline.
create table private.sim_outbox (
  id bigint generated always as identity primary key,
  device_id uuid not null references public.devices (id) on delete cascade,
  kind text not null check (kind in ('watering', 'notification')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index sim_outbox_device_idx on private.sim_outbox (device_id, id);

-- Defense in depth: no API role can reach these, and no policies are defined.
alter table private.sim_devices enable row level security;
alter table private.sim_zones enable row level security;
alter table private.sim_outbox enable row level security;

-- ---------------------------------------------------------------------------
-- Formatting (mirrors mobile/src/utils/format.ts so messages read the same)
-- ---------------------------------------------------------------------------

create or replace function private.fmt_duration(p_seconds double precision)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_seconds < 60 then round(p_seconds)::int || ' sec'
    when round(p_seconds / 60) < 60 then round(p_seconds / 60)::int || ' min'
    when round(p_seconds / 60)::int % 60 = 0 then (round(p_seconds / 60)::int / 60) || ' h'
    else (round(p_seconds / 60)::int / 60) || ' h ' || (round(p_seconds / 60)::int % 60) || ' min'
  end;
$$;

create or replace function private.fmt_liters(p_liters numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_liters < 10 then to_char(p_liters, 'FM990.0') else round(p_liters)::text end || ' L';
$$;

-- ---------------------------------------------------------------------------
-- Delivery: straight to the server when online, into the device buffer otherwise
-- ---------------------------------------------------------------------------

create or replace function private.sim_notify(
  p_device_id uuid,
  p_user_id uuid,
  p_zone_id uuid,
  p_kind text,
  p_title text,
  p_message text,
  p_at timestamptz,
  p_deliver boolean
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_deliver then
    insert into public.notifications (user_id, zone_id, kind, title, message, created_at, read_at)
    values (
      p_user_id, p_zone_id, p_kind, p_title, p_message, p_at,
      -- Back-filled history arrives already read.
      case when p_at < now() - interval '30 minutes' then p_at + interval '10 minutes' end
    );
  else
    insert into private.sim_outbox (device_id, kind, payload)
    values (p_device_id, 'notification', jsonb_build_object(
      'user_id', p_user_id, 'zone_id', p_zone_id, 'kind', p_kind,
      'title', p_title, 'message', p_message, 'created_at', p_at
    ));
  end if;
end;
$$;

create or replace function private.sim_record_watering(
  p_device_id uuid,
  p_user_id uuid,
  p_zone_id uuid,
  p_zone_name text,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_water_l numeric,
  p_before double precision,
  p_after double precision,
  p_deliver boolean
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_event jsonb := jsonb_build_object(
    'user_id', p_user_id, 'zone_id', p_zone_id, 'zone_name', p_zone_name,
    'started_at', p_started_at, 'ended_at', p_ended_at,
    'duration_sec', round(extract(epoch from p_ended_at - p_started_at))::int,
    'water_used_l', p_water_l,
    'moisture_before', round(p_before)::int, 'moisture_after', round(p_after)::int
  );
begin
  if p_deliver then
    insert into public.watering_events (
      user_id, zone_id, zone_name, started_at, ended_at, duration_sec,
      water_used_l, moisture_before, moisture_after, created_at
    )
    select user_id, zone_id, zone_name, started_at, ended_at, duration_sec,
           water_used_l, moisture_before, moisture_after, ended_at
    from jsonb_to_record(v_event) as e(
      user_id uuid, zone_id uuid, zone_name text, started_at timestamptz, ended_at timestamptz,
      duration_sec int, water_used_l numeric, moisture_before int, moisture_after int
    );
  else
    insert into private.sim_outbox (device_id, kind, payload) values (p_device_id, 'watering', v_event);
  end if;
end;
$$;

-- Delivers everything buffered while offline, oldest first. Returns watering events synced.
create or replace function private.sim_flush_outbox(p_device_id uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  r record;
  v_synced integer := 0;
begin
  for r in select * from private.sim_outbox where device_id = p_device_id order by id loop
    if r.kind = 'watering' then
      insert into public.watering_events (
        user_id, zone_id, zone_name, started_at, ended_at, duration_sec,
        water_used_l, moisture_before, moisture_after
      )
      select e.user_id, e.zone_id, e.zone_name, e.started_at, e.ended_at, e.duration_sec,
             e.water_used_l, e.moisture_before, e.moisture_after
      from jsonb_to_record(r.payload) as e(
        user_id uuid, zone_id uuid, zone_name text, started_at timestamptz, ended_at timestamptz,
        duration_sec int, water_used_l numeric, moisture_before int, moisture_after int
      )
      -- The zone may have been removed while the device was offline.
      where exists (select 1 from public.zones z where z.id = e.zone_id);
      v_synced := v_synced + 1;
    else
      insert into public.notifications (user_id, zone_id, kind, title, message, created_at)
      select n.user_id, n.zone_id, n.kind, n.title, n.message, n.created_at
      from jsonb_to_record(r.payload) as n(
        user_id uuid, zone_id uuid, kind text, title text, message text, created_at timestamptz
      );
    end if;
  end loop;
  delete from private.sim_outbox where device_id = p_device_id;
  return v_synced;
end;
$$;

-- ---------------------------------------------------------------------------
-- Physics + firmware for one zone, from p_from to p_to in steps of ≤ 1 minute.
-- A live tick is a single 5 s step; provisioning replays days of history.
-- ---------------------------------------------------------------------------

create or replace function private.sim_run_zone(
  p_zone_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_online boolean,
  p_timezone text,
  p_settings public.user_settings,
  p_notify_after timestamptz
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  s private.sim_zones%rowtype;
  z public.zones%rowtype;
  v_at timestamptz := p_from;
  v_next timestamptz;
  v_dt double precision;          -- step length (minutes)
  v_local timestamp;
  v_hour double precision;
  v_temp double precision;        -- true soil temperature (°C)
  v_read_t numeric;               -- what the sensors report
  v_read_m double precision;
  v_eff integer;
  v_bonus integer;
  v_duration double precision;
  v_water numeric;
  v_notify boolean;
  -- Replays log every 5 minutes; live ticks log once a minute.
  v_log_every interval := case when p_to - p_from > interval '10 minutes' then interval '5 minutes' else interval '1 minute' end;
begin
  if p_to <= p_from then
    return;
  end if;
  select * into s from private.sim_zones where zone_id = p_zone_id for update;
  if not found then
    return;
  end if;
  select * into z from public.zones where id = p_zone_id;
  if not found then
    return;
  end if;

  while v_at < p_to loop
    v_next := least(p_to, v_at + interval '1 minute');
    v_dt := extract(epoch from v_next - v_at) / 60.0;
    v_at := v_next;
    v_notify := v_at >= p_notify_after;
    v_local := v_at at time zone p_timezone;

    -- The daily water counter follows the device's local day.
    if s.water_day is distinct from v_local::date then
      s.water_day := v_local::date;
      s.water_today_l := 0;
    end if;

    -- Soil temperature: day/night curve peaking around 15:00, plus a slow wander.
    v_hour := extract(hour from v_local) + extract(minute from v_local) / 60.0;
    s.temp_drift := greatest(-1.5, least(1.5, s.temp_drift + (random() - 0.5) * 0.1 * v_dt));
    v_temp := s.temp_base + s.temp_amplitude * sin(2 * pi() * (v_hour - 9) / 24) + s.temp_drift;
    v_read_t := round((v_temp + (random() - 0.5) * 0.2)::numeric, 1);
    v_eff := private.effective_threshold(z.base_threshold, v_read_t, p_settings.dynamic_threshold);

    -- Soil moisture: evaporation (faster in warm soil) or the pump refilling it.
    if s.pump_running then
      s.moisture := least(100, s.moisture + s.rise_rate * v_dt);
      s.water_today_l := s.water_today_l + s.flow_lpm * v_dt;
    else
      s.moisture := greatest(0, s.moisture - s.dry_rate * greatest(0.3, 1 + 0.05 * (v_temp - 25)) * v_dt);
    end if;
    -- Capacitive sensor noise (±0.4 %).
    v_read_m := greatest(0, least(100, s.moisture + (random() - 0.5) * 0.8));

    -- Firmware: threshold-controlled irrigation, refilling 15 % past the threshold.
    if s.pump_running then
      if v_read_m >= v_eff + 15 or v_at - s.pump_started_at >= interval '15 minutes' then
        v_duration := extract(epoch from v_at - s.pump_started_at);
        v_water := round((v_duration / 60 * s.flow_lpm)::numeric, 2);
        s.pump_running := false;
        s.pump_changed_at := v_at;
        s.last_watered_at := v_at;
        perform private.sim_record_watering(
          z.device_id, z.user_id, z.id, z.name, s.pump_started_at, v_at, v_water,
          s.moisture_at_start, v_read_m, p_online
        );
        if v_notify and p_settings.notify_irrigation then
          perform private.sim_notify(
            z.device_id, z.user_id, z.id, 'irrigation_completed',
            'Irrigation completed — ' || z.name,
            format('Watered for %s (%s). Soil moisture is back to %s%%.',
              private.fmt_duration(v_duration), private.fmt_liters(v_water), round(v_read_m)),
            v_at, p_online
          );
        end if;
      end if;
    elsif v_read_m < v_eff then
      s.pump_running := true;
      s.pump_changed_at := v_at;
      s.pump_started_at := v_at;
      s.moisture_at_start := v_read_m;
      if v_notify and p_settings.notify_irrigation then
        perform private.sim_notify(
          z.device_id, z.user_id, z.id, 'irrigation_started',
          'Irrigation started — ' || z.name,
          format('Moisture fell to %s%%, below the %s%% threshold. The pump switched on automatically.',
            round(v_read_m), v_eff),
          v_at, p_online
        );
      end if;
    end if;

    -- Alerts: at most one of each kind per zone every 6 hours.
    v_bonus := case when v_read_t >= 35 then 10 when v_read_t >= 30 then 5 else 0 end;
    if v_bonus > s.heat_bonus
      and (s.last_heat_alert_at is null or v_at - s.last_heat_alert_at >= interval '6 hours') then
      s.last_heat_alert_at := v_at;
      if v_notify and p_settings.notify_high_temperature then
        perform private.sim_notify(
          z.device_id, z.user_id, z.id, 'high_temperature',
          'Warm soil — ' || z.name,
          case
            when p_settings.dynamic_threshold then
              format('Soil temperature reached %s°C. The threshold was raised by %s%% to compensate.', round(v_read_t), v_bonus)
            else
              format('Soil temperature reached %s°C. Dynamic threshold is off, so watering still starts below %s%%.', round(v_read_t), z.base_threshold)
          end,
          v_at, p_online
        );
      end if;
    end if;
    s.heat_bonus := v_bonus;

    if v_read_m < 25
      and (s.last_low_alert_at is null or v_at - s.last_low_alert_at >= interval '6 hours') then
      s.last_low_alert_at := v_at;
      if v_notify and p_settings.notify_low_moisture then
        perform private.sim_notify(
          z.device_id, z.user_id, z.id, 'low_moisture',
          'Low moisture — ' || z.name,
          format('Soil moisture dropped to %s%%, into the dry range.', round(v_read_m)),
          v_at, p_online
        );
      end if;
    end if;

    -- Data logging: the device reports a reading to the server.
    if p_online and (s.last_logged_at is null or v_at - s.last_logged_at >= v_log_every) then
      insert into public.sensor_readings (zone_id, user_id, recorded_at, moisture, temperature)
      values (z.id, z.user_id, v_at, round(v_read_m::numeric, 1), v_read_t);
      s.last_logged_at := v_at;
    end if;
  end loop;

  update private.sim_zones set
    moisture = s.moisture,
    temp_drift = s.temp_drift,
    pump_running = s.pump_running,
    pump_changed_at = s.pump_changed_at,
    pump_started_at = s.pump_started_at,
    moisture_at_start = s.moisture_at_start,
    last_watered_at = s.last_watered_at,
    water_today_l = s.water_today_l,
    water_day = s.water_day,
    heat_bonus = s.heat_bonus,
    last_heat_alert_at = s.last_heat_alert_at,
    last_low_alert_at = s.last_low_alert_at,
    last_logged_at = s.last_logged_at
  where zone_id = p_zone_id;

  -- Live values only reach the server while the device is online.
  if p_online then
    update public.zones set
      moisture = round(v_read_m::numeric, 1),
      temperature = v_read_t,
      effective_threshold = v_eff,
      pump_state = case when s.pump_running then 'running' else 'idle' end,
      pump_since = s.pump_changed_at,
      last_watered_at = s.last_watered_at,
      water_used_today_l = round(s.water_today_l::numeric, 2),
      last_reading_at = p_to
    where id = p_zone_id;
  end if;
end;
$$;

-- Advances one device (all of its zones) to p_to and handles Wi-Fi drop / reconnect.
create or replace function private.sim_run_device(
  p_device_id uuid,
  p_to timestamptz default now(),
  p_notify_after timestamptz default now() - interval '12 hours'
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  d public.devices%rowtype;
  sd private.sim_devices%rowtype;
  st public.user_settings%rowtype;
  v_online boolean;
  v_from timestamptz;
  v_synced integer;
  v_zone uuid;
begin
  select * into sd from private.sim_devices where device_id = p_device_id for update;
  if not found then
    return;
  end if;
  select * into d from public.devices where id = p_device_id;
  insert into public.user_settings (user_id) values (d.user_id) on conflict (user_id) do nothing;
  select * into st from public.user_settings where user_id = d.user_id;

  v_online := not d.demo_offline;
  -- Never replay more than 3 days (e.g. after the cron job was paused for a while).
  v_from := greatest(sd.simulated_at, p_to - interval '3 days');

  -- The server notices connectivity changes itself, so these are delivered right away.
  if v_online and sd.offline_since is not null then
    v_synced := private.sim_flush_outbox(p_device_id);
    update private.sim_devices set offline_since = null where device_id = p_device_id;
    if st.notify_connectivity then
      perform private.sim_notify(
        p_device_id, d.user_id, null, 'device_online', 'ESP32 back online',
        case
          when v_synced > 1 then format('Connection restored. %s watering events recorded offline were synced.', v_synced)
          when v_synced = 1 then 'Connection restored. 1 watering event recorded offline was synced.'
          else 'Connection restored. Live readings resumed.'
        end,
        p_to, true
      );
    end if;
  elsif not v_online and sd.offline_since is null then
    update private.sim_devices set offline_since = p_to where device_id = p_device_id;
    if st.notify_connectivity then
      perform private.sim_notify(
        p_device_id, d.user_id, null, 'device_offline', 'ESP32 offline',
        'Lost Wi-Fi connection. Irrigation continues on the device using its stored thresholds.',
        p_to, true
      );
    end if;
  end if;

  for v_zone in select zone_id from private.sim_zones where device_id = p_device_id loop
    perform private.sim_run_zone(v_zone, v_from, p_to, v_online, d.timezone, st, p_notify_after);
  end loop;

  update private.sim_devices set simulated_at = p_to where device_id = p_device_id;
  if v_online then
    update public.devices set
      online = true,
      last_seen_at = p_to,
      -- Signal strength wanders around -58 dBm.
      wifi_rssi = greatest(-75, least(-48,
        coalesce(wifi_rssi, -58) + round((random() - 0.5) * 3 + (-58 - coalesce(wifi_rssi, -58)) * 0.1)::int))
    where id = p_device_id;
  elsif d.online then
    update public.devices set online = false where id = p_device_id;
  end if;
end;
$$;

-- Called by pg_cron every 5 seconds.
create or replace function private.sim_tick()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_device uuid;
begin
  -- Skip this tick if the previous one is still running.
  if not pg_try_advisory_xact_lock(hashtext('moistrak.sim_tick')) then
    return;
  end if;
  for v_device in
    select sd.device_id
    from private.sim_devices sd
    join public.devices d on d.id = sd.device_id
    where d.simulated
  loop
    begin
      perform private.sim_run_device(v_device, now(), now() - interval '12 hours');
    exception when others then
      raise warning 'MOISTRAK simulator failed for device %: %', v_device, sqlerrm;
    end;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- Fills device-owned columns on insert and keeps the effective threshold in sync.
create or replace function private.zones_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dynamic boolean;
begin
  if tg_op = 'INSERT' or new.base_threshold is distinct from old.base_threshold then
    select s.dynamic_threshold into v_dynamic from public.user_settings s where s.user_id = new.user_id;
    v_dynamic := coalesce(v_dynamic, true);
  end if;

  if tg_op = 'INSERT' then
    if new.position is null then
      select coalesce(max(z.position), 0) + 1 into new.position from public.zones z where z.device_id = new.device_id;
    end if;
    -- First reading, taken as soon as the sensor is plugged in.
    new.moisture := coalesce(new.moisture, round((56 + random() * 10)::numeric, 1));
    new.temperature := coalesce(new.temperature, round((26.5 + random() * 2)::numeric, 1));
    new.effective_threshold := private.effective_threshold(new.base_threshold, new.temperature, v_dynamic);
  elsif new.base_threshold is distinct from old.base_threshold then
    new.effective_threshold := private.effective_threshold(new.base_threshold, new.temperature, v_dynamic);
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger zones_before_write before insert or update on public.zones
  for each row execute function private.zones_before_write();

-- New zones on a simulated device get a physical model (by plant photo / pot size).
create or replace function private.zones_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text;
begin
  select d.timezone into v_tz from public.devices d where d.id = new.device_id and d.simulated;
  if not found then
    return null;
  end if;

  insert into private.sim_zones (
    zone_id, device_id, moisture, temp_base, temp_amplitude, dry_rate, rise_rate, flow_lpm, water_day
  )
  select
    new.id, new.device_id, new.moisture,
    p.temp_base + (random() - 0.5) * 0.6,
    p.temp_amplitude,
    p.dry_rate * (0.9 + random() * 0.2),
    p.rise_rate,
    p.flow_lpm,
    (now() at time zone v_tz)::date
  from (
    select * from (values
      -- image,        mean °C, swing, dry %/min, fill %/min, L/min
      ('mango',        27.0,    3.0,   0.022,     3.0,        1.0),  -- large pot: ~2 waterings a day
      ('lemon',        27.6,    3.0,   0.035,     3.5,        0.8),  -- ~3 a day
      ('seedlings',    29.6,    3.2,   0.28,      6.0,        0.3),  -- small sunny pot: cycles every ~50 min (demo)
      ('strawberry',   27.2,    2.8,   0.06,      4.5,        0.5)   -- ~5 a day
    ) as v(image, temp_base, temp_amplitude, dry_rate, rise_rate, flow_lpm)
  ) p
  where p.image = new.image;
  return null;
end;
$$;

create trigger zones_after_insert after insert on public.zones
  for each row execute function private.zones_after_insert();

-- The server confirms a threshold change in the notification feed.
create or replace function private.zones_after_threshold_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, zone_id, kind, title, message)
  values (
    new.user_id, new.id, 'threshold_updated',
    'Threshold updated — ' || new.name,
    format('Moisture threshold set to %s%%.', new.base_threshold)
      || case
        when new.effective_threshold > new.base_threshold then
          format(' Warm soil adds +%s%%, so watering starts below %s%%.',
            new.effective_threshold - new.base_threshold, new.effective_threshold)
        else ''
      end
  );
  return null;
end;
$$;

create trigger zones_threshold_changed after update of base_threshold on public.zones
  for each row when (old.base_threshold is distinct from new.base_threshold)
  execute function private.zones_after_threshold_change();

-- "ID:n" record numbers, sequential per user.
create or replace function private.watering_events_assign_record_no()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select coalesce(max(e.record_no), 0) + 1 into new.record_no
  from public.watering_events e
  where e.user_id = new.user_id;
  return new;
end;
$$;

create trigger watering_events_record_no before insert on public.watering_events
  for each row execute function private.watering_events_assign_record_no();

-- ---------------------------------------------------------------------------
-- Provisioning: every account gets a (virtual) controller with three starter zones.
-- ---------------------------------------------------------------------------

create or replace function private.provision_garden(p_user_id uuid, p_history interval default interval '3 days')
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_device uuid;
  v_start timestamptz := now() - p_history;
begin
  select id into v_device from public.devices where user_id = p_user_id;
  if found then
    return v_device;
  end if;

  insert into public.user_settings (user_id) values (p_user_id) on conflict (user_id) do nothing;

  insert into public.devices (user_id, ip_address, wifi_ssid, wifi_rssi, last_seen_at)
  values (p_user_id, '192.168.1.50', 'Garden-WiFi', -58, v_start)
  returning id into v_device;
  insert into private.sim_devices (device_id, simulated_at) values (v_device, v_start);

  insert into public.zones (
    device_id, user_id, name, plant, image, sensor_channel, base_threshold, moisture, temperature, last_reading_at
  )
  values
    (v_device, p_user_id, 'Mango Pot', 'Mango', 'mango', 1, 40, 66, 26.0, v_start),
    (v_device, p_user_id, 'Lemon Pot', 'Lemon', 'lemon', 2, 35, 52, 26.4, v_start),
    (v_device, p_user_id, 'Lychee Pot', 'Lychee', 'seedlings', 3, 40, 58, 28.0, v_start);

  -- Fast-forward the device through the history window so trends, watering
  -- history and notifications are populated from the very first login.
  perform private.sim_run_device(v_device, now(), now() - interval '12 hours');
  return v_device;
end;
$$;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name)
  values (
    new.id,
    left(coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Gardener'
    ), 80)
  )
  on conflict (id) do nothing;

  begin
    perform private.provision_garden(new.id);
  exception when others then
    -- Never block sign-up; the API reports a missing device instead.
    raise warning 'MOISTRAK: could not provision a garden for %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Retention (scheduled hourly)
-- ---------------------------------------------------------------------------

create or replace function private.cleanup()
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from public.sensor_readings where recorded_at < now() - interval '14 days';
  delete from public.notifications where created_at < now() - interval '30 days';
  delete from public.watering_events where ended_at < now() - interval '90 days';
  delete from cron.job_run_details where end_time < now() - interval '2 hours';
end;
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
