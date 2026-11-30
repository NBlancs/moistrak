-- =============================================================================
-- User profile avatars: DiceBear Sprouts PNG default (seeded by user ID) +
-- authenticated profile updates for username (`name`) and `avatar_url`.
-- =============================================================================

alter table public.profiles
  add column if not exists avatar_url text;

alter table public.profiles
  drop constraint if exists profiles_avatar_url_check;

alter table public.profiles
  add constraint profiles_avatar_url_check check (
    avatar_url is null
    or (char_length(avatar_url) between 1 and 500 and avatar_url ~ '^https?://')
  );

grant update (name, avatar_url) on public.profiles to authenticated;

-- Backfill existing accounts that do not yet have a profile image.
update public.profiles
set avatar_url = 'https://api.dicebear.com/11.x/sprouts/png?seed=' || id::text
where avatar_url is null;

-- Assign a deterministic DiceBear Sprouts PNG avatar seeded by user ID on sign-up.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name, avatar_url)
  values (
    new.id,
    left(coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Gardener'
    ), 80),
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'avatar_url'), ''),
      'https://api.dicebear.com/11.x/sprouts/png?seed=' || new.id::text
    )
  )
  on conflict (id) do nothing;

  begin
    perform private.provision_garden(new.id);
  exception when others then
    raise warning 'MOISTRAK: could not provision a garden for %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;
