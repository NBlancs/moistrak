-- =============================================================================
-- Soil pH and NPK (Nitrogen, Phosphorus, Potassium) sensor support
--
-- Adds ph, nitrogen, phosphorus, and potassium columns to public.zones and
-- public.sensor_readings, updates private.sim_zones and the virtual ESP32
-- simulator (private.sim_run_zone, triggers, provisioning) so demo data
-- produces realistic pH and NPK values alongside moisture and temperature.
-- =============================================================================

alter table public.zones
  add column if not exists ph numeric(4, 2) not null default 6.50 check (ph between 0 and 14),
  add column if not exists nitrogen integer not null default 45 check (nitrogen between 0 and 5000),
  add column if not exists phosphorus integer not null default 30 check (phosphorus between 0 and 5000),
  add column if not exists potassium integer not null default 120 check (potassium between 0 and 5000);

alter table public.sensor_readings
  add column if not exists ph numeric(4, 2) check (ph between 0 and 14),
  add column if not exists nitrogen integer check (nitrogen between 0 and 5000),
  add column if not exists phosphorus integer check (phosphorus between 0 and 5000),
  add column if not exists potassium integer check (potassium between 0 and 5000);

alter table private.sim_zones
  add column if not exists ph_base double precision not null default 6.5,
  add column if not exists ph_drift double precision not null default 0,
  add column if not exists nitrogen_base double precision not null default 45,
  add column if not exists phosphorus_base double precision not null default 30,
  add column if not exists potassium_base double precision not null default 120;

-- Backfill existing zones and sim_zones with plant-appropriate baseline NPK & pH.
update public.zones z
set
  ph = case z.image
    when 'mango' then 6.30
    when 'lemon' then 6.10
    when 'strawberry' then 6.00
    else 6.50
  end,
  nitrogen = case z.image
    when 'mango' then 48
    when 'lemon' then 52
    when 'strawberry' then 40
    else 42
  end,
  phosphorus = case z.image
    when 'mango' then 32
    when 'lemon' then 28
    when 'strawberry' then 36
    else 34
  end,
  potassium = case z.image
    when 'mango' then 135
    when 'lemon' then 125
    when 'strawberry' then 140
    else 115
  end;

update private.sim_zones s
set
  ph_base = z.ph,
  nitrogen_base = z.nitrogen,
  phosphorus_base = z.phosphorus,
  potassium_base = z.potassium
from public.zones z
where z.id = s.zone_id;

-- ---------------------------------------------------------------------------
-- Updated simulator: models soil moisture, temperature, pH, and NPK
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
  v_read_ph numeric;
  v_read_n integer;
  v_read_p integer;
  v_read_k integer;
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

    -- Soil pH and NPK: slow natural drift + small sensor noise.
    s.ph_drift := greatest(-0.25, least(0.25, s.ph_drift + (random() - 0.5) * 0.02 * v_dt));
    v_read_ph := round(greatest(3.0, least(9.0, s.ph_base + s.ph_drift + (random() - 0.5) * 0.06))::numeric, 2);
    v_read_n := greatest(0, least(1999, round(s.nitrogen_base + (random() - 0.5) * 4)::int));
    v_read_p := greatest(0, least(1999, round(s.phosphorus_base + (random() - 0.5) * 3)::int));
    v_read_k := greatest(0, least(1999, round(s.potassium_base + (random() - 0.5) * 6)::int));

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
      insert into public.sensor_readings (zone_id, user_id, recorded_at, moisture, temperature, ph, nitrogen, phosphorus, potassium)
      values (z.id, z.user_id, v_at, round(v_read_m::numeric, 1), v_read_t, v_read_ph, v_read_n, v_read_p, v_read_k);
      s.last_logged_at := v_at;
    end if;
  end loop;

  update private.sim_zones set
    moisture = s.moisture,
    temp_drift = s.temp_drift,
    ph_drift = s.ph_drift,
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
      ph = v_read_ph,
      nitrogen = v_read_n,
      phosphorus = v_read_p,
      potassium = v_read_k,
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

-- Updated triggers for initial NPK & pH values on newly created zones.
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
    new.ph := coalesce(new.ph, round((6.1 + random() * 0.7)::numeric, 2));
    new.nitrogen := coalesce(new.nitrogen, round(38 + random() * 16)::int);
    new.phosphorus := coalesce(new.phosphorus, round(26 + random() * 12)::int);
    new.potassium := coalesce(new.potassium, round(105 + random() * 35)::int);
    new.effective_threshold := private.effective_threshold(new.base_threshold, new.temperature, v_dynamic);
  elsif new.base_threshold is distinct from old.base_threshold then
    new.effective_threshold := private.effective_threshold(new.base_threshold, new.temperature, v_dynamic);
  end if;

  new.updated_at := now();
  return new;
end;
$$;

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
    zone_id, device_id, moisture, temp_base, temp_amplitude, dry_rate, rise_rate, flow_lpm, water_day,
    ph_base, nitrogen_base, phosphorus_base, potassium_base
  )
  select
    new.id, new.device_id, new.moisture,
    p.temp_base + (random() - 0.5) * 0.6,
    p.temp_amplitude,
    p.dry_rate * (0.9 + random() * 0.2),
    p.rise_rate,
    p.flow_lpm,
    (now() at time zone v_tz)::date,
    coalesce(new.ph, p.ph_base),
    coalesce(new.nitrogen, p.n_base),
    coalesce(new.phosphorus, p.p_base),
    coalesce(new.potassium, p.k_base)
  from (
    select * from (values
      -- image,        mean °C, swing, dry %/min, fill %/min, L/min, pH,   N,  P,  K
      ('mango',        27.0,    3.0,   0.022,     3.0,        1.0,   6.30, 48, 32, 135),
      ('lemon',        27.6,    3.0,   0.035,     3.5,        0.8,   6.10, 52, 28, 125),
      ('seedlings',    29.6,    3.2,   0.28,      6.0,        0.3,   6.50, 42, 34, 115),
      ('strawberry',   27.2,    2.8,   0.06,      4.5,        0.5,   6.00, 40, 36, 140)
    ) as v(image, temp_base, temp_amplitude, dry_rate, rise_rate, flow_lpm, ph_base, n_base, p_base, k_base)
  ) p
  where p.image = case when new.image in ('mango', 'lemon', 'seedlings', 'strawberry') then new.image else 'seedlings' end;
  return null;
end;
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
