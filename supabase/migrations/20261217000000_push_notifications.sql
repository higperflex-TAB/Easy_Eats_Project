-- Push notification pipeline: device tokens, worker claiming, and delivery state.
--
-- The notification_outbox has been populated since the order pipeline landed,
-- but nothing has ever drained it. This migration adds:
--   1. push_tokens      - Expo push tokens owned by an account or one guest order
--   2. register_* RPCs  - the only way a client may write a token
--   3. claim_notification_jobs - atomic, service-role-only outbox claiming
--
-- Sending itself lives in supabase/functions/push-worker. The schedule is
-- created separately from the dashboard because it needs the service-role key
-- in Vault; see supabase/push-worker-cron.sql.

begin;

-- pg_net lets pg_cron call the Edge Function over HTTPS. pg_cron and Vault are
-- already enabled on the hosted project.
create extension if not exists pg_net with schema extensions;

alter table public.notification_outbox
  drop constraint if exists notification_outbox_status_check;

alter table public.notification_outbox
  add constraint notification_outbox_status_check
  check (status in ('pending', 'sending', 'sent', 'failed', 'dead', 'skipped'));

alter table public.notification_outbox
  add column if not exists last_error text,
  add column if not exists claimed_at timestamptz;

-- Due jobs are claimed oldest-first. The partial index stays small as the
-- outbox drains and does not compete with the history rows.
create index if not exists notification_outbox_due_idx
  on public.notification_outbox (available_at, id)
  where status = 'pending';

-- A token belongs to exactly one target: a signed-in account, or one guest
-- order's tracking token. Guests have no auth user, and signed-in customers are
-- resolved through orders.customer_id instead of duplicating a row per order.
create table if not exists public.push_tokens (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete cascade,
  order_id uuid references public.orders (id) on delete cascade,
  expo_token text not null,
  platform text not null check (platform in ('ios', 'android')),
  device_label text,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint push_tokens_target_check check (num_nonnulls(user_id, order_id) = 1),
  constraint push_tokens_token_check check (
    expo_token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,}\]$'
  ),
  constraint push_tokens_device_label_check check (
    device_label is null or char_length(device_label) between 1 and 80
  ),
  constraint push_tokens_user_token_key unique (user_id, expo_token),
  constraint push_tokens_order_token_key unique (order_id, expo_token)
);

create index if not exists push_tokens_user_idx
  on public.push_tokens (user_id)
  where user_id is not null;
create index if not exists push_tokens_order_idx
  on public.push_tokens (order_id)
  where order_id is not null;
create index if not exists push_tokens_token_idx
  on public.push_tokens (expo_token);

drop trigger if exists push_tokens_set_updated_at on public.push_tokens;
create trigger push_tokens_set_updated_at
before update on public.push_tokens
for each row execute function public.set_updated_at();

alter table public.push_tokens enable row level security;

-- Clients never touch the table directly. The RPCs below are the write path,
-- and the worker reads it with the service role.
revoke all on table public.push_tokens from anon, authenticated;
grant select, insert, update, delete on table public.push_tokens to service_role;
grant select, update on table public.notification_outbox to service_role;

-- Registers (or refreshes) this device for the signed-in account. Called by the
-- customer client and the separate staff client; auth.uid() identifies which.
create or replace function public.register_push_token(
  p_expo_token text,
  p_platform text,
  p_device_label text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if p_platform not in ('ios', 'android') then
    raise exception 'INVALID_PLATFORM' using errcode = 'P0001';
  end if;
  if p_expo_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,}\]$' then
    raise exception 'INVALID_PUSH_TOKEN' using errcode = 'P0001';
  end if;

  insert into public.push_tokens (user_id, expo_token, platform, device_label)
  values (
    v_uid,
    p_expo_token,
    p_platform,
    nullif(btrim(p_device_label), '')
  )
  on conflict (user_id, expo_token) do update
  set
    platform = excluded.platform,
    device_label = coalesce(excluded.device_label, push_tokens.device_label),
    enabled = true,
    last_seen_at = now(),
    updated_at = now();
end;
$$;

revoke all on function public.register_push_token(text, text, text)
  from public, anon;
grant execute on function public.register_push_token(text, text, text)
  to authenticated;

-- For guests: the order tracking token is the receipt and the credential. It
-- only ever attaches this device to that one unfinished order.
create or replace function public.register_order_push_token(
  p_tracking_token text,
  p_expo_token text,
  p_platform text,
  p_device_label text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if p_platform not in ('ios', 'android') then
    raise exception 'INVALID_PLATFORM' using errcode = 'P0001';
  end if;
  if p_expo_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,}\]$' then
    raise exception 'INVALID_PUSH_TOKEN' using errcode = 'P0001';
  end if;

  select *
  into v_order
  from public.orders
  where tracking_token = p_tracking_token
    and status not in ('completed', 'rejected', 'cancelled', 'expired')
  for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  insert into public.push_tokens (order_id, expo_token, platform, device_label)
  values (
    v_order.id,
    p_expo_token,
    p_platform,
    nullif(btrim(p_device_label), '')
  )
  on conflict (order_id, expo_token) do update
  set
    platform = excluded.platform,
    device_label = coalesce(excluded.device_label, push_tokens.device_label),
    enabled = true,
    last_seen_at = now(),
    updated_at = now();

  -- A guest device only follows its newest unfinished order.
  delete from public.push_tokens
  where expo_token = p_expo_token
    and order_id is not null
    and order_id <> v_order.id;
end;
$$;

revoke all on function public.register_order_push_token(text, text, text, text)
  from public;
grant execute on function public.register_order_push_token(text, text, text, text)
  to anon, authenticated;

-- Signing out stops this device receiving that account's pushes. Guest rows
-- are cleaned up by the worker when the order reaches a terminal status.
create or replace function public.unregister_push_token(p_expo_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;

  delete from public.push_tokens
  where user_id = auth.uid()
    and expo_token = p_expo_token;
end;
$$;

revoke all on function public.unregister_push_token(text)
  from public, anon;
grant execute on function public.unregister_push_token(text)
  to authenticated;

-- The worker claims due jobs in one statement so overlapping invocations cannot
-- send the same row twice. Stuck claims are reclaimed after five minutes; the
-- delivery contract is therefore at-least-once, not exactly-once.
create or replace function public.claim_notification_jobs(p_limit integer default 25)
returns setof public.notification_outbox
language sql
security definer
set search_path = public
as $$
  update public.notification_outbox
  set
    status = 'sending',
    claimed_at = now(),
    attempts = attempts + 1
  where id in (
    select id
    from public.notification_outbox
    where (
        status = 'pending'
        and available_at <= now()
      )
      or (
        status = 'sending'
        and claimed_at < now() - interval '5 minutes'
      )
    order by available_at, id
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  )
  returning *;
$$;

revoke all on function public.claim_notification_jobs(integer)
  from public, anon, authenticated;
grant execute on function public.claim_notification_jobs(integer)
  to service_role;

comment on table public.push_tokens is
  'Expo push tokens owned by an account or one unfinished guest order.';
comment on function public.claim_notification_jobs(integer) is
  'Service-role-only claim used by the push-worker Edge Function.';

commit;
