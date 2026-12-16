-- Region-hardening RPCs.
--
-- Client-facing functions accept p_region_code and validate the restaurant,
-- invite, order, or membership before any action is performed. Internal
-- implementations remain callable only by the security-definer wrappers.

alter function public.claim_restaurant_staff(text)
  rename to claim_restaurant_staff_v1;

alter function public.advance_order_status(
  uuid, public.order_status, text
) rename to advance_order_status_v1;

alter function public.expire_my_restaurant_orders()
  rename to expire_my_restaurant_orders_v1;

alter function public.track_order(text)
  rename to track_order_v1;

revoke all on function public.claim_restaurant_staff_v1(text) from public;
revoke all on function public.advance_order_status_v1(
  uuid, public.order_status, text
) from public;
revoke all on function public.expire_my_restaurant_orders_v1() from public;
revoke all on function public.track_order_v1(text) from public;

create or replace function public.claim_restaurant_staff(
  p_code text,
  p_region_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.restaurant_staff_invites%rowtype;
  v_restaurant public.restaurants%rowtype;
begin
  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
  end if;

  select *
  into v_invite
  from public.restaurant_staff_invites
  where code = upper(btrim(coalesce(p_code, '')))
    and (expires_at is null or expires_at > now());

  if not found then
    raise exception 'INVALID_INVITE_CODE' using errcode = 'P0001';
  end if;

  select *
  into v_restaurant
  from public.restaurants
  where id = v_invite.restaurant_id;

  if v_restaurant.region_code <> p_region_code then
    raise exception 'REGION_MISMATCH:%:%', v_restaurant.region_code, p_region_code
      using errcode = 'P0001';
  end if;

  return public.claim_restaurant_staff_v1(p_code);
end;
$$;

create or replace function public.advance_order_status(
  p_order_id uuid,
  p_next public.order_status,
  p_note text default null,
  p_region_code text default 'ZM'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_region_code text;
begin
  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
  end if;

  select restaurants.region_code
  into v_region_code
  from public.orders
  join public.restaurants on restaurants.id = orders.restaurant_id
  where orders.id = p_order_id;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_region_code <> p_region_code then
    raise exception 'REGION_MISMATCH:%:%', v_region_code, p_region_code
      using errcode = 'P0001';
  end if;

  return public.advance_order_status_v1(p_order_id, p_next, p_note);
end;
$$;

create or replace function public.expire_my_restaurant_orders(
  p_region_code text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_membership record;
  v_count integer := 0;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
  end if;

  for v_membership in
    select restaurant_members.restaurant_id
    from public.restaurant_members
    join public.restaurants on restaurants.id = restaurant_members.restaurant_id
    where restaurant_members.user_id = auth.uid()
      and restaurants.region_code = p_region_code
  loop
    v_count := v_count + public.expire_stale_orders_for(v_membership.restaurant_id);
  end loop;

  return v_count;
end;
$$;

create or replace function public.track_order(
  p_token text,
  p_region_code text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_region_code text;
begin
  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
  end if;

  select orders.id, restaurants.region_code
  into v_order_id, v_region_code
  from public.orders
  join public.restaurants on restaurants.id = orders.restaurant_id
  where orders.tracking_token = btrim(coalesce(p_token, ''));

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_region_code <> p_region_code then
    raise exception 'REGION_MISMATCH:%:%', v_region_code, p_region_code
      using errcode = 'P0001';
  end if;

  return public.track_order_v1(p_token);
end;
$$;

create or replace function public.get_merchant_queue(
  p_restaurant_id uuid,
  p_region_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_region_code text;
  v_queue jsonb;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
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

  perform public.expire_stale_orders_for(p_restaurant_id);

  select coalesce(
    jsonb_agg(public.order_payload(orders.id) order by orders.placed_at),
    '[]'::jsonb
  )
  into v_queue
  from public.orders
  where orders.restaurant_id = p_restaurant_id
    and orders.status in ('placed', 'accepted', 'preparing', 'ready');

  return v_queue;
end;
$$;

create or replace function public.get_merchant_order(
  p_order_id uuid,
  p_region_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_restaurant_id uuid;
  v_region_code text;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
  end if;

  select orders.restaurant_id, restaurants.region_code
  into v_restaurant_id, v_region_code
  from public.orders
  join public.restaurants on restaurants.id = orders.restaurant_id
  where orders.id = p_order_id;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_region_code <> p_region_code then
    raise exception 'REGION_MISMATCH:%:%', v_region_code, p_region_code
      using errcode = 'P0001';
  end if;

  if not public.is_restaurant_member(v_restaurant_id) then
    raise exception 'NOT_AUTHORISED' using errcode = 'P0001';
  end if;

  return public.order_payload(p_order_id);
end;
$$;

create or replace function public.update_restaurant_settings(
  p_restaurant_id uuid,
  p_region_code text,
  p_is_accepting_orders boolean default null,
  p_notification_sound boolean default null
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
    updated_at = now()
  where restaurant_id = p_restaurant_id;

  return jsonb_build_object(
    'restaurantId', p_restaurant_id,
    'regionCode', p_region_code
  );
end;
$$;

revoke all on function public.claim_restaurant_staff(text, text) from public;
revoke all on function public.advance_order_status(
  uuid, public.order_status, text, text
) from public;
revoke all on function public.expire_my_restaurant_orders(text) from public;
revoke all on function public.track_order(text, text) from public;
revoke all on function public.get_merchant_queue(uuid, text) from public;
revoke all on function public.get_merchant_order(uuid, text) from public;
revoke all on function public.update_restaurant_settings(
  uuid, text, boolean, boolean
) from public;

grant execute on function public.claim_restaurant_staff(text, text) to authenticated;
grant execute on function public.advance_order_status(
  uuid, public.order_status, text, text
) to authenticated;
grant execute on function public.expire_my_restaurant_orders(text) to authenticated;
grant execute on function public.track_order(text, text) to anon, authenticated;
grant execute on function public.get_merchant_queue(uuid, text) to authenticated;
grant execute on function public.get_merchant_order(uuid, text) to authenticated;
grant execute on function public.update_restaurant_settings(
  uuid, text, boolean, boolean
) to authenticated;

-- The app now changes settings only through the region-hardened RPC.
revoke update on table public.restaurant_settings from authenticated;
