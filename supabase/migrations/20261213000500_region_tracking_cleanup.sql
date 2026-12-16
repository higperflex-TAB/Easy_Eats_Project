-- Remove the unused order-id variable from the region-aware tracking wrapper.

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

revoke all on function public.track_order(text, text) from public;
grant execute on function public.track_order(text, text) to anon, authenticated;
