-- =============================================================================
-- Demo account:  demo@moistrak.app  /  moistrak123
--
-- Inserting the auth user fires private.handle_new_user(), which creates the
-- profile, settings, a virtual ESP32 with three zones and three days of history.
-- Safe to re-run: does nothing if the account already exists.
-- =============================================================================

do $$
declare
  v_user_id uuid := gen_random_uuid();
begin
  if exists (select 1 from auth.users where email = 'demo@moistrak.app') then
    raise notice 'Demo account already exists';
    return;
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  values (
    '00000000-0000-0000-0000-000000000000', v_user_id, 'authenticated', 'authenticated',
    'demo@moistrak.app', extensions.crypt('moistrak123', extensions.gen_salt('bf', 10)), now(),
    '{"provider": "email", "providers": ["email"]}', '{"name": "Demo Gardener"}', now(), now(),
    '', '', '', ''
  );

  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (
    v_user_id::text, v_user_id,
    jsonb_build_object('sub', v_user_id::text, 'email', 'demo@moistrak.app', 'email_verified', true),
    'email', now(), now(), now()
  );
end;
$$;

-- Dedicated administrator account: admin@moistrak.app / MoistrakAdmin123!
do $$
declare
  v_admin_id uuid := gen_random_uuid();
begin
  if exists (select 1 from auth.users where email = 'admin@moistrak.app') then
    raise notice 'Admin account already exists';
    return;
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  values (
    '00000000-0000-0000-0000-000000000000', v_admin_id, 'authenticated', 'authenticated',
    'admin@moistrak.app', extensions.crypt('MoistrakAdmin123!', extensions.gen_salt('bf', 10)), now(),
    '{"provider": "email", "providers": ["email"], "role": "admin"}', '{"name": "MOISTRAK Admin"}', now(), now(),
    '', '', '', ''
  );

  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (
    v_admin_id::text, v_admin_id,
    jsonb_build_object('sub', v_admin_id::text, 'email', 'admin@moistrak.app', 'email_verified', true),
    'email', now(), now(), now()
  );
end;
$$;
