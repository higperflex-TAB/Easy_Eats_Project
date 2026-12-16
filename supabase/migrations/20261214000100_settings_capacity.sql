-- Expose the kitchen capacity ceiling to the staff settings RPC so it can be
-- verified (and later edited from the merchant portal) without direct table
-- writes. The 5-argument version stays internal to avoid overload ambiguity.

alter function public.update_restaurant_settings(
  uuid, text, boolean, boolean, boolean
) rename to update_restaurant_settings_v2;

revoke all on function public.update_restaurant_settings_v2(
  uuid, text, boolean, boolean, boolean
) from public;

create or replace function public.update_restaurant_settings(
  p_restaurant_id uuid,
  p_region_code text,
  p_is_accepting_orders boolean default null,
  p_notification_sound boolean default null,
  p_auto_accept boolean default null,
  p_max_active_orders integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_region_code text;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
  end if;

  if p_max_active_orders is not null and p_max_active_orders not between 1 and 500 then
    raise exception 'INVALID_MAX_ACTIVE_ORDERS' using errcode = 'P0001';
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

  update public.restaurant_settings
  set
    is_accepting_orders = coalesce(p_is_accepting_orders, is_accepting_orders),
    notification_sound = coalesce(p_notification_sound, notification_sound),
    auto_accept = coalesce(p_auto_accept, auto_accept),
    max_active_orders = coalesce(p_max_active_orders, max_active_orders),
    updated_at = now()
  where restaurant_id = p_restaurant_id;

  return jsonb_build_object(
    'restaurantId', p_restaurant_id,
    'regionCode', p_region_code
  );
end;
$$;

revoke all on function public.update_restaurant_settings(
  uuid, text, boolean, boolean, boolean, integer
) from public;

grant execute on function public.update_restaurant_settings(
  uuid, text, boolean, boolean, boolean, integer
) to authenticated;
