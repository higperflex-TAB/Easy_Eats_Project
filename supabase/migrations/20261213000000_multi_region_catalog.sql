-- Add regional isolation to the catalog and checkout RPC.
--
-- Existing Zambia rows remain the default. Zimbabwe rows use region_code = 'ZW'.
-- The 9-argument place_order wrapper validates the region before calling the
-- existing server-authoritative 8-argument implementation.

alter table public.restaurants
  add column if not exists region_code text not null default 'ZM';

alter table public.menu_categories
  add column if not exists region_code text not null default 'ZM';

alter table public.menu_items
  add column if not exists region_code text not null default 'ZM';

alter table public.restaurants
  drop constraint if exists restaurants_region_code_check;
alter table public.restaurants
  add constraint restaurants_region_code_check
  check (region_code in ('ZW', 'ZM'));

alter table public.menu_categories
  drop constraint if exists menu_categories_region_code_check;
alter table public.menu_categories
  add constraint menu_categories_region_code_check
  check (region_code in ('ZW', 'ZM'));

alter table public.menu_items
  drop constraint if exists menu_items_region_code_check;
alter table public.menu_items
  add constraint menu_items_region_code_check
  check (region_code in ('ZW', 'ZM'));

create index if not exists restaurants_region_active_idx
  on public.restaurants (region_code, is_active, sort_order);

create index if not exists menu_categories_region_idx
  on public.menu_categories (region_code, sort_order);

create index if not exists menu_items_region_idx
  on public.menu_items (region_code, is_available, sort_order);

-- Keep existing catalog rows on Zambia until the seed explicitly changes them.
update public.restaurants
set region_code = 'ZM'
where region_code is null or region_code = '';

update public.menu_categories
set region_code = 'ZM'
where region_code is null or region_code = '';

update public.menu_items
set region_code = 'ZM'
where region_code is null or region_code = '';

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

  return public.place_order(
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

revoke execute on function public.place_order(
  text, jsonb, text, text, text, text, text, text
) from anon, authenticated;

grant execute on function public.place_order(
  text, jsonb, text, text, text, text, text, text, text
) to anon, authenticated;
