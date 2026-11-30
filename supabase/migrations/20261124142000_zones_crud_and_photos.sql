-- =============================================================================
-- Zones CRUD (edit / delete), custom plant photo URLs, storage bucket,
-- live ESP32 channel tracking, and dedicated real-time zone for demo@moistrak.app.
-- =============================================================================

alter table public.devices
  add column if not exists live_channels smallint[] not null default '{}'::smallint[];

alter table public.zones
  drop constraint if exists zones_image_check;

alter table public.zones
  add constraint zones_image_check check (
    char_length(image) between 1 and 500
    and (
      image in ('mango', 'lemon', 'seedlings', 'strawberry')
      or image ~ '^https?://'
    )
  );

drop policy if exists "Users delete their zones" on public.zones;
create policy "Users delete their zones" on public.zones
  for delete to authenticated using ((select auth.uid()) = user_id);

grant delete on table public.zones to authenticated;
grant update (name, plant, image, sensor_channel, base_threshold) on public.zones to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'plant-photos',
  'plant-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

do $$
declare
  v_user_id uuid;
  v_device_id uuid;
begin
  select d.user_id, d.id into v_user_id, v_device_id
  from public.devices d
  join auth.users u on u.id = d.user_id
  where u.email = 'demo@moistrak.app'
  limit 1;

  if v_device_id is not null and not exists (
    select 1 from public.zones z where z.device_id = v_device_id and z.sensor_channel = 4
  ) then
    insert into public.zones (
      device_id, user_id, name, plant, image, sensor_channel, base_threshold, moisture, temperature
    )
    values (
      v_device_id, v_user_id, 'ESP32 Sensor Pot', 'ESP32 Live Sensor', 'seedlings', 4, 40, 50.0, 26.5
    );
  end if;

  if v_device_id is not null then
    update public.devices
    set live_channels = array[4]::smallint[]
    where id = v_device_id;
  end if;
end $$;
