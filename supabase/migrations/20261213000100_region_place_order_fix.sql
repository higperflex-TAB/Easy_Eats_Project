-- Avoid overload ambiguity between the legacy 8-argument implementation and
-- the regional 9-argument wrapper. Keep the legacy implementation internal
-- and expose only the regional RPC to client roles.

alter function public.place_order(
  text, jsonb, text, text, text, text, text, text
) rename to place_order_v1;

create or replace function public.place_order(
  p_restaurant_slug text,
  p_items jsonb,
  p_delivery_address text,
  p_customer_name text default null,
  p_customer_phone text default null,
  p_delivery_notes text default null,
  p_payment_method text default 'cash',
  p_idempotency_key text default null,
  p_region_code text default 'ZM'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_restaurant public.restaurants%rowtype;
  v_entry record;
  v_item public.menu_items%rowtype;
begin
  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
  end if;

  select *
  into v_restaurant
  from public.restaurants
  where slug = p_restaurant_slug
    and region_code = p_region_code
    and is_active;

  if not found then
    raise exception 'RESTAURANT_NOT_FOUND' using errcode = 'P0001';
  end if;

  for v_entry in
    select value
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb))
  loop
    if jsonb_typeof(v_entry.value) <> 'object' then
      continue;
    end if;

    select *
    into v_item
    from public.menu_items
    where slug = v_entry.value->>'itemSlug'
      and restaurant_id = v_restaurant.id
      and region_code = p_region_code
      and is_available;

    if not found then
      raise exception 'ITEM_UNAVAILABLE:%', coalesce(v_entry.value->>'itemSlug', 'unknown')
        using errcode = 'P0001';
    end if;
  end loop;

  return public.place_order_v1(
    p_restaurant_slug,
    p_items,
    p_delivery_address,
    p_customer_name,
    p_customer_phone,
    p_delivery_notes,
    p_payment_method,
    p_idempotency_key
  );
end;
$$;

revoke execute on function public.place_order_v1(
  text, jsonb, text, text, text, text, text, text
) from anon, authenticated;

grant execute on function public.place_order(
  text, jsonb, text, text, text, text, text, text, text
) to anon, authenticated;
