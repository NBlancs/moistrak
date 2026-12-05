-- =============================================================================
-- Water flow sensor (FS300A) live flow rate + Auto/Manual irrigation control
--
-- Adds:
--   - public.zones.flow_rate_lpm (L/min, latest instantaneous flow rate)
--   - public.sensor_readings.flow_rate_lpm (L/min, logged history)
--   - public.user_settings.irrigation_mode ('auto' | 'manual')
--   - public.user_settings.manual_pump_on (boolean, manual relay command)
-- =============================================================================

alter table public.zones
  add column if not exists flow_rate_lpm numeric(6, 2) not null default 0 check (flow_rate_lpm between 0 and 200);

alter table public.sensor_readings
  add column if not exists flow_rate_lpm numeric(6, 2) check (flow_rate_lpm between 0 and 200);

alter table public.user_settings
  add column if not exists irrigation_mode text not null default 'auto' check (irrigation_mode in ('auto', 'manual')),
  add column if not exists manual_pump_on boolean not null default false;

grant update (irrigation_mode, manual_pump_on) on public.user_settings to authenticated;
