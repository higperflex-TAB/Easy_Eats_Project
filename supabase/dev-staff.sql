-- Development-only staff account for the QuickEats restaurant portal.
--
-- Run this AFTER 20261210000000_orders_and_merchant.sql and seed.sql when you
-- want to sign in immediately without the Supabase Auth email-confirmation
-- round trip. It is not part of the migration history on purpose: it writes to
-- the auth schema and must never reach a real deployment.
--
--   email:    kitchen@quickeats.dev
--   password: QuickEatsDev1!
--
-- Sign in through Profile -> Restaurant portal -> Sign in, then claim a kitchen
-- invite code (KFC-DEV-01, PIZZA-DEV-01, INN-DEV-01, DRINKS-DEV-01, or
-- KITCHEN-DEV-01). The account still needs that membership: this only skips
-- email confirmation.
--
-- Safe to re-run; it does nothing when the account already exists.

do $$
declare
  v_user_id uuid;
  v_crypto_schema text;
  v_password_hash text;
begin
  if exists (select 1 from auth.users where email = 'kitchen@quickeats.dev') then
    raise notice 'Dev staff account already exists: kitchen@quickeats.dev';
    return;
  end if;

  select namespace.nspname
  into v_crypto_schema
  from pg_extension as extension
  join pg_namespace as namespace on namespace.oid = extension.extnamespace
  where extension.extname = 'pgcrypto';

  if v_crypto_schema is null then
    raise exception
      'pgcrypto is not installed; enable it under Database > Extensions, or create the account through the portal instead.';
  end if;

  execute format('select %I.crypt($1, %I.gen_salt(''bf''))', v_crypto_schema, v_crypto_schema)
  into v_password_hash
  using 'QuickEatsDev1!';

  insert into auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    created_at,
    updated_at,
    raw_app_meta_data,
    raw_user_meta_data,
    confirmation_token,
    recovery_token,
    email_change,
    email_change_token_new
  )
  values (
    '00000000-0000-0000-0000-000000000000',
    gen_random_uuid(),
    'authenticated',
    'authenticated',
    'kitchen@quickeats.dev',
    v_password_hash,
    now(),
    now(),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Dev Kitchen"}'::jsonb,
    '',
    '',
    '',
    ''
  )
  returning id into v_user_id;

  insert into auth.identities (
    id,
    user_id,
    provider_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  )
  values (
    gen_random_uuid(),
    v_user_id,
    v_user_id::text,
    jsonb_build_object(
      'sub', v_user_id::text,
      'email', 'kitchen@quickeats.dev',
      'email_verified', true
    ),
    'email',
    now(),
    now(),
    now()
  );

  raise notice 'Created dev staff account kitchen@quickeats.dev';
end
$$;
