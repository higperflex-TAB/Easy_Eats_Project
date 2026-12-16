-- Push worker schedule (operator script, not a migration).
--
-- Secrets cannot live in a reviewed migration, so this file is run once per
-- environment after `supabase functions deploy push-worker`.
--
-- Prerequisites
--   1. Replace <project-ref> below with the hosted project ref
--      (`node ./node_modules/supabase/dist/supabase.js projects list`, or the
--      value in .temp/project-ref after `supabase link`).
--   2. Store the project's default secret key in Vault — the same key shown
--      under Settings → API keys (`sb_secret_...`, or the legacy service_role
--      JWT on older projects). Never commit it:
--
--        select vault.create_secret(
--          '<secret-key>',
--          'push_worker_service_key',
--          'apikey used by pg_cron to invoke push-worker'
--        );
--
--      `vault.create_secret` fails if the name already exists; rotate with
--      `select vault.update_secret(id, '<new-key>') from vault.secrets where name = 'push_worker_service_key';`.
--
--   3. Deploy the function with JWT verification off (the config file already
--      declares this) and run this file:
--
--        node ./node_modules/supabase/dist/supabase.js functions deploy push-worker --no-verify-jwt
--        node ./node_modules/supabase/dist/supabase.js db query --remote --file supabase/push-worker-cron.sql
--
-- The key is read from Vault at run time, so rotating it only needs
-- `select vault.update_secret(<id>, '<new-key>')`.

begin;

create or replace function public.drain_notification_outbox()
returns bigint
language plpgsql
security definer
set search_path = public, net, vault
as $$
declare
  v_key text;
  v_url constant text := 'https://<project-ref>.supabase.co/functions/v1/push-worker';
  v_request_id bigint;
begin
  if position('<project-ref>' in v_url) > 0 then
    raise exception 'Replace <project-ref> in drain_notification_outbox() before scheduling it';
  end if;

  select decrypted_secret
  into v_key
  from vault.decrypted_secrets
  where name = 'push_worker_service_key';

  if v_key is null then
    raise notice 'push_worker_service_key is missing from Vault; skipping';
    return null;
  end if;

  select net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', v_key,
      'Authorization', 'Bearer ' || v_key
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
  into v_request_id;

  return v_request_id;
end;
$$;

revoke all on function public.drain_notification_outbox()
  from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not enabled; schedule the worker another way';
    return;
  end if;

  if exists (select 1 from cron.job where jobname = 'quickeats-push-worker') then
    perform cron.unschedule('quickeats-push-worker');
  end if;

  perform cron.schedule(
    'quickeats-push-worker',
    '* * * * *',
    'select public.drain_notification_outbox()'
  );
end
$$;

commit;

-- Check the schedule and recent runs:
--   select jobname, schedule, active from cron.job;
--   select status_code, content, created from net._http_response order by created desc limit 5;
