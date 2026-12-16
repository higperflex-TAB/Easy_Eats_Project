-- Staff settings: expose prep time, acceptance deadline, and re-alert cadence
-- to the portal. These columns existed since the orders migration and already
-- drive ready-time estimates, expiry, and re-alerts; staff could only change
-- them with SQL. The portal also edits max_active_orders through this RPC.
--
-- The previous 6-argument version is kept internal so PostgREST still resolves
-- update_restaurant_settings unambiguously when the new arguments are omitted.

begin;

alter function public.update_restaurant_settings(
  uuid, text, boolean, boolean, boolean, integer
) rename to update_restaurant_settings_v3;

revoke all on function public.update_restaurant_settings_v3(
  uuid, text, boolean, boolean, boolean, integer
) from public, anon, authenticated;

-- The earlier renamed version kept its authenticated grant when it was
-- renamed, leaving a way around the capacity check. Close that too.
do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'update_restaurant_settings_v2'
  ) then
    revoke all on function public.update_restaurant_settings_v2(
      uuid, text, boolean, boolean, boolean
    ) from public, anon, authenticated;
  end if;
end
$$;

create or replace function public.update_restaurant_settings(
  p_restaurant_id uuid,
  p_region_code text,
  p_is_accepting_orders boolean default null,
  p_notification_sound boolean default null,
  p_auto_accept boolean default null,
  p_max_active_orders integer default null,
  p_prep_time_minutes integer default null,
  p_accept_deadline_seconds integer default null,
  p_re_alert_every_seconds integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_region_code text;
  v_settings public.restaurant_settings%rowtype;
  v_deadline integer;
  v_re_alert integer;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
  end if;

  -- Ranges mirror the table's check constraints.
  if p_max_active_orders is not null and p_max_active_orders not between 1 and 500 then
    raise exception 'INVALID_MAX_ACTIVE_ORDERS' using errcode = 'P0001';
  end if;
  if p_prep_time_minutes is not null and p_prep_time_minutes not between 1 and 240 then
    raise exception 'INVALID_PREP_TIME' using errcode = 'P0001';
  end if;
  if p_accept_deadline_seconds is not null
    and p_accept_deadline_seconds not between 30 and 3600 then
    raise exception 'INVALID_ACCEPT_DEADLINE' using errcode = 'P0001';
  end if;
  if p_re_alert_every_seconds is not null
    and p_re_alert_every_seconds not between 15 and 900 then
    raise exception 'INVALID_RE_ALERT' using errcode = 'P0001';
  end if;

  select region_code
  into v_region_code
  from public.restaurants
  where id = p_restaurant_id;

  if not found then
    raise exception 'RESTAURANT_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_region_code <> p_region_code then
    raise exception 'REGION_MISMATCH:%:%', v_region_code, p_region_code
      using errcode = 'P0001';
  end if;

  if not public.is_restaurant_member(p_restaurant_id) then
    raise exception 'NOT_AUTHORISED' using errcode = 'P0001';
  end if;

  select *
  into v_settings
  from public.restaurant_settings
  where restaurant_id = p_restaurant_id
  for update;

  if not found then
    raise exception 'RESTAURANT_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- A reminder cadence at or after the deadline would never fire before expiry.
  -- Only check when one of the two is actually being changed, so existing rows
  -- cannot block unrelated toggles.
  if p_accept_deadline_seconds is not null or p_re_alert_every_seconds is not null then
    v_deadline := coalesce(p_accept_deadline_seconds, v_settings.accept_deadline_seconds);
    v_re_alert := coalesce(p_re_alert_every_seconds, v_settings.re_alert_every_seconds);

    if v_re_alert >= v_deadline then
      raise exception 'RE_ALERT_AFTER_DEADLINE' using errcode = 'P0001';
    end if;
  end if;

  update public.restaurant_settings
  set
    is_accepting_orders = coalesce(p_is_accepting_orders, is_accepting_orders),
    notification_sound = coalesce(p_notification_sound, notification_sound),
    auto_accept = coalesce(p_auto_accept, auto_accept),
    max_active_orders = coalesce(p_max_active_orders, max_active_orders),
    prep_time_minutes = coalesce(p_prep_time_minutes, prep_time_minutes),
    accept_deadline_seconds = coalesce(p_accept_deadline_seconds, accept_deadline_seconds),
    re_alert_every_seconds = coalesce(p_re_alert_every_seconds, re_alert_every_seconds),
    updated_at = now()
  where restaurant_id = p_restaurant_id;

  return jsonb_build_object(
    'restaurantId', p_restaurant_id,
    'regionCode', p_region_code
  );
end;
$$;

revoke all on function public.update_restaurant_settings(
  uuid, text, boolean, boolean, boolean, integer, integer, integer, integer
) from public, anon;

grant execute on function public.update_restaurant_settings(
  uuid, text, boolean, boolean, boolean, integer, integer, integer, integer
) to authenticated;

comment on function public.update_restaurant_settings(
  uuid, text, boolean, boolean, boolean, integer, integer, integer, integer
) is
  'Updates kitchen settings; re-alert cadence must stay shorter than the accept deadline.';

commit;
