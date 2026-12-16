-- Order control and intake hardening.
--
-- 1. Customer cancellation for placed/accepted orders, by owned order id or by
--    tracking token (guests).
-- 2. claim_order() attaches a guest order to the signed-in account.
-- 3. place_order_v1 scopes idempotency replay to the caller, validates key
--    format, and enforces the restaurant's max_active_orders ceiling.
--
-- The public regional place_order() wrapper is unchanged; it still delegates to
-- place_order_v1().

-- ---------------------------------------------------------------------------
-- Idempotency: keys are scoped to the caller, and must look like a generated
-- token rather than a guessable word.
-- ---------------------------------------------------------------------------

alter table public.orders
  drop constraint if exists orders_idempotency_key_format;

alter table public.orders
  add constraint orders_idempotency_key_format
  check (
    idempotency_key is null
    or idempotency_key ~ '^[A-Za-z0-9_-]{16,128}$'
  );

drop index if exists public.orders_idempotency_key_idx;

create unique index if not exists orders_idempotency_scope_idx
  on public.orders (
    coalesce(customer_id, '00000000-0000-0000-0000-000000000000'::uuid),
    idempotency_key
  )
  where idempotency_key is not null;

-- ---------------------------------------------------------------------------
-- place_order_v1: same server-authoritative pricing as before, plus:
--   * a retry only replays the caller's own order,
--   * generated key shape is validated,
--   * a busy kitchen refuses new orders instead of silently stacking them.
-- ---------------------------------------------------------------------------

create or replace function public.place_order_v1(
  p_restaurant_slug text,
  p_items jsonb,
  p_delivery_address text,
  p_customer_name text default null,
  p_customer_phone text default null,
  p_delivery_notes text default null,
  p_payment_method text default 'cash',
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_restaurant public.restaurants%rowtype;
  v_settings public.restaurant_settings%rowtype;
  v_existing public.orders%rowtype;
  v_item public.menu_items%rowtype;
  v_group public.menu_option_groups%rowtype;
  v_entry record;
  v_row record;
  v_option_ids text[];
  v_option_id text;
  v_group_ids text[];
  v_group_snapshot jsonb;
  v_group_delta integer;
  v_group_count integer;
  v_matched integer;
  v_duplicate_count integer;
  v_snapshot jsonb;
  v_options_total integer;
  v_quantity integer;
  v_line_unit integer;
  v_line_total integer;
  v_subtotal integer := 0;
  v_rows jsonb := '[]'::jsonb;
  v_order_id uuid := gen_random_uuid();
  v_short_code text;
  v_note text;
  v_idempotency_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_active_count integer;
  v_now timestamptz := now();
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART' using errcode = 'P0001';
  end if;

  if jsonb_array_length(p_items) > 50 then
    raise exception 'CART_TOO_LARGE' using errcode = 'P0001';
  end if;

  if p_delivery_address is null or length(btrim(p_delivery_address)) = 0 then
    raise exception 'MISSING_ADDRESS' using errcode = 'P0001';
  end if;

  if length(p_delivery_address) > 300 then
    raise exception 'ADDRESS_TOO_LONG' using errcode = 'P0001';
  end if;

  if p_payment_method not in ('cash', 'card', 'mobile_money') then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = 'P0001';
  end if;

  if v_idempotency_key is not null
    and v_idempotency_key !~ '^[A-Za-z0-9_-]{16,128}$' then
    raise exception 'INVALID_IDEMPOTENCY_KEY' using errcode = 'P0001';
  end if;

  select *
  into v_restaurant
  from public.restaurants
  where slug = p_restaurant_slug
    and is_active;

  if not found then
    raise exception 'RESTAURANT_NOT_FOUND' using errcode = 'P0001';
  end if;

  select *
  into v_settings
  from public.restaurant_settings
  where restaurant_id = v_restaurant.id;

  if not found then
    insert into public.restaurant_settings (restaurant_id)
    values (v_restaurant.id)
    returning * into v_settings;
  end if;

  if not v_settings.is_accepting_orders then
    raise exception 'RESTAURANT_PAUSED' using errcode = 'P0001';
  end if;

  -- A retry may only replay the caller's own order. Guests have no identity, so
  -- their key space stays shared; authenticated callers are scoped by customer.
  if v_idempotency_key is not null then
    select *
    into v_existing
    from public.orders
    where idempotency_key = v_idempotency_key
      and customer_id is not distinct from auth.uid();

    if found then
      return public.order_payload(v_existing.id);
    end if;
  end if;

  -- A ready order still occupies the counter, so it counts toward the ceiling.
  -- The advisory lock serialises concurrent checkouts for the same restaurant.
  perform pg_advisory_xact_lock(hashtext(v_restaurant.id::text)::bigint);

  select count(*)
  into v_active_count
  from public.orders
  where restaurant_id = v_restaurant.id
    and status in ('placed', 'accepted', 'preparing', 'ready');

  if v_active_count >= v_settings.max_active_orders then
    raise exception 'RESTAURANT_AT_CAPACITY' using errcode = 'P0001';
  end if;

  for v_entry in
    select value, ordinality
    from jsonb_array_elements(p_items) with ordinality
  loop
    if jsonb_typeof(v_entry.value) <> 'object' then
      raise exception 'INVALID_ITEM' using errcode = 'P0001';
    end if;

    select *
    into v_item
    from public.menu_items
    where slug = v_entry.value->>'itemSlug'
      and restaurant_id = v_restaurant.id
      and is_available;

    if not found then
      raise exception 'ITEM_UNAVAILABLE:%', coalesce(v_entry.value->>'itemSlug', 'unknown')
        using errcode = 'P0001';
    end if;

    v_quantity := coalesce((v_entry.value->>'quantity')::integer, 0);

    if v_quantity < 1 or v_quantity > 99 then
      raise exception 'INVALID_QUANTITY:%', v_item.slug using errcode = 'P0001';
    end if;

    if v_entry.value ? 'optionKeys' and jsonb_typeof(v_entry.value->'optionKeys') <> 'array' then
      raise exception 'INVALID_OPTIONS:%', v_item.slug using errcode = 'P0001';
    end if;

    select coalesce(array_agg(value), array[]::text[])
    into v_option_ids
    from jsonb_array_elements_text(coalesce(v_entry.value->'optionKeys', '[]'::jsonb));

    if coalesce(array_length(v_option_ids, 1), 0) > 40 then
      raise exception 'TOO_MANY_OPTIONS:%', v_item.slug using errcode = 'P0001';
    end if;

    select count(distinct option_id)
    into v_duplicate_count
    from unnest(v_option_ids) as option_id;

    if v_duplicate_count <> coalesce(array_length(v_option_ids, 1), 0) then
      raise exception 'DUPLICATE_OPTION:%', v_item.slug using errcode = 'P0001';
    end if;

    -- Every submitted option key must resolve to an available option of this
    -- item, otherwise a tampered cart could smuggle in another item's options.
    select count(*)
    into v_matched
    from public.menu_option_groups
    join public.menu_options
      on menu_options.group_id = menu_option_groups.id
    where menu_option_groups.menu_item_id = v_item.id
      and menu_options.is_available
      and (menu_option_groups.key || ':' || menu_options.key) = any(v_option_ids);

    if v_matched <> coalesce(array_length(v_option_ids, 1), 0) then
      raise exception 'INVALID_OPTION:%', v_item.slug using errcode = 'P0001';
    end if;

    v_options_total := 0;
    v_snapshot := '[]'::jsonb;

    for v_group in
      select *
      from public.menu_option_groups
      where menu_item_id = v_item.id
      order by sort_order
    loop
      select
        coalesce(
          jsonb_agg(
            jsonb_build_object(
              'groupKey', v_group.key,
              'groupTitle', v_group.title,
              'optionKey', menu_options.key,
              'label', menu_options.label,
              'priceDeltaNgwee', menu_options.price_delta_ngwee
            )
            order by menu_options.sort_order
          ),
          '[]'::jsonb
        ),
        coalesce(sum(menu_options.price_delta_ngwee), 0),
        count(*)
      into v_group_snapshot, v_group_delta, v_group_count
      from public.menu_options
      where menu_options.group_id = v_group.id
        and menu_options.is_available
        and (v_group.key || ':' || menu_options.key) = any(v_option_ids);

      if v_group_count < greatest(v_group.min_selections, case when v_group.is_required then 1 else 0 end) then
        raise exception 'MISSING_REQUIRED_OPTION:%:%', v_item.slug, v_group.key
          using errcode = 'P0001';
      end if;

      if v_group.max_selections is not null and v_group_count > v_group.max_selections then
        raise exception 'TOO_MANY_OPTIONS:%:%', v_item.slug, v_group.key
          using errcode = 'P0001';
      end if;

      if v_group.selection = 'single' and v_group_count > 1 then
        raise exception 'TOO_MANY_OPTIONS:%:%', v_item.slug, v_group.key
          using errcode = 'P0001';
      end if;

      v_snapshot := v_snapshot || v_group_snapshot;
      v_options_total := v_options_total + v_group_delta;
    end loop;

    v_line_unit := greatest(0, v_item.base_price_ngwee + v_options_total);
    v_line_total := v_line_unit * v_quantity;
    v_subtotal := v_subtotal + v_line_total;

    v_note := nullif(btrim(coalesce(v_entry.value->>'note', '')), '');
    if v_note is not null and length(v_note) > 300 then
      raise exception 'NOTE_TOO_LONG:%', v_item.slug using errcode = 'P0001';
    end if;

    v_rows := v_rows || jsonb_build_array(
      jsonb_build_object(
        'menuItemId', v_item.id,
        'itemSlug', v_item.slug,
        'itemName', v_item.name,
        'quantity', v_quantity,
        'basePrice', v_item.base_price_ngwee,
        'optionsPrice', v_options_total,
        'unitPrice', v_line_unit,
        'lineTotal', v_line_total,
        'options', v_snapshot,
        'note', v_note,
        'sortOrder', v_entry.ordinality
      )
    );
  end loop;

  if v_subtotal <= 0 then
    raise exception 'INVALID_TOTAL' using errcode = 'P0001';
  end if;

  v_short_code := upper(substr(replace(v_order_id::text, '-', ''), 1, 6));

  insert into public.orders (
    id,
    short_code,
    restaurant_id,
    customer_id,
    status,
    subtotal_ngwee,
    delivery_fee_ngwee,
    total_ngwee,
    payment_method,
    payment_status,
    customer_name,
    customer_phone,
    delivery_address,
    delivery_notes,
    idempotency_key,
    placed_at,
    estimated_ready_at
  )
  values (
    v_order_id,
    v_short_code,
    v_restaurant.id,
    auth.uid(),
    'placed',
    v_subtotal,
    v_settings.delivery_fee_ngwee,
    v_subtotal + v_settings.delivery_fee_ngwee,
    p_payment_method,
    'pending',
    nullif(btrim(coalesce(p_customer_name, '')), ''),
    nullif(btrim(coalesce(p_customer_phone, '')), ''),
    btrim(p_delivery_address),
    nullif(btrim(coalesce(p_delivery_notes, '')), ''),
    v_idempotency_key,
    v_now,
    v_now + make_interval(mins => v_settings.prep_time_minutes + 15)
  );

  for v_row in select value from jsonb_array_elements(v_rows)
  loop
    insert into public.order_items (
      order_id,
      menu_item_id,
      item_slug,
      item_name,
      quantity,
      base_price_ngwee,
      options_price_ngwee,
      unit_price_ngwee,
      line_total_ngwee,
      options_snapshot,
      note,
      sort_order
    )
    values (
      v_order_id,
      (v_row.value->>'menuItemId')::uuid,
      v_row.value->>'itemSlug',
      v_row.value->>'itemName',
      (v_row.value->>'quantity')::integer,
      (v_row.value->>'basePrice')::integer,
      (v_row.value->>'optionsPrice')::integer,
      (v_row.value->>'unitPrice')::integer,
      (v_row.value->>'lineTotal')::integer,
      coalesce(v_row.value->'options', '[]'::jsonb),
      nullif(v_row.value->>'note', ''),
      (v_row.value->>'sortOrder')::integer
    );
  end loop;

  insert into public.order_status_events (order_id, from_status, to_status, actor_id, actor_role)
  values (v_order_id, null, 'placed', auth.uid(), 'customer');

  insert into public.notification_outbox (order_id, recipient_role, event, payload)
  values (
    v_order_id,
    'restaurant',
    'order.placed',
    jsonb_build_object(
      'orderId', v_order_id,
      'shortCode', v_short_code,
      'totalNgwee', v_subtotal + v_settings.delivery_fee_ngwee,
      'autoAccept', v_settings.auto_accept
    )
  );

  if v_settings.auto_accept then
    update public.orders
    set status = 'accepted', accepted_at = v_now
    where id = v_order_id;

    insert into public.order_status_events (order_id, from_status, to_status, actor_role, note)
    values (v_order_id, 'placed', 'accepted', 'system', 'Auto-accepted by restaurant settings');

    insert into public.notification_outbox (order_id, recipient_role, event)
    values (v_order_id, 'customer', 'order.accepted');
  end if;

  return public.order_payload(v_order_id);
end;
$$;

revoke execute on function public.place_order_v1(
  text, jsonb, text, text, text, text, text, text
) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Cancellation. Customers may cancel before cooking starts; the kitchen keeps
-- using reject for placed/accepted orders.
-- ---------------------------------------------------------------------------

create or replace function public.cancel_order_core(
  p_order_id uuid,
  p_region_code text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_region_code text;
  v_note text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  select region_code
  into v_region_code
  from public.restaurants
  where id = v_order.restaurant_id;

  if v_region_code <> p_region_code then
    raise exception 'REGION_MISMATCH:%:%', v_region_code, p_region_code
      using errcode = 'P0001';
  end if;

  if v_order.status not in ('placed', 'accepted') then
    raise exception 'ORDER_NOT_CANCELLABLE:%', v_order.status
      using errcode = 'P0001';
  end if;

  update public.orders
  set
    status = 'cancelled',
    cancelled_at = now()
  where id = v_order.id;

  insert into public.order_status_events (
    order_id,
    from_status,
    to_status,
    actor_id,
    actor_role,
    note
  )
  values (
    v_order.id,
    v_order.status,
    'cancelled',
    auth.uid(),
    'customer',
    v_note
  );

  insert into public.notification_outbox (order_id, recipient_role, event, payload)
  values (
    v_order.id,
    'restaurant',
    'order.cancelled',
    jsonb_build_object(
      'orderId', v_order.id,
      'shortCode', v_order.short_code,
      'reason', coalesce(v_note, '')
    )
  );

  return public.order_payload(v_order.id);
end;
$$;

create or replace function public.cancel_order(
  p_order_id uuid,
  p_region_code text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer_id uuid;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select customer_id
  into v_customer_id
  from public.orders
  where id = p_order_id;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_customer_id is distinct from auth.uid() then
    raise exception 'NOT_AUTHORISED_ORDER' using errcode = 'P0001';
  end if;

  return public.cancel_order_core(p_order_id, p_region_code, p_reason);
end;
$$;

create or replace function public.cancel_order_by_token(
  p_token text,
  p_region_code text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
begin
  select id
  into v_order_id
  from public.orders
  where tracking_token = btrim(coalesce(p_token, ''));

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  return public.cancel_order_core(v_order_id, p_region_code, p_reason);
end;
$$;

revoke all on function public.cancel_order_core(uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.cancel_order(uuid, text, text)
  from public, anon;
revoke all on function public.cancel_order_by_token(text, text, text)
  from public;

grant execute on function public.cancel_order(uuid, text, text) to authenticated;
grant execute on function public.cancel_order_by_token(text, text, text)
  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Claim a guest order for the signed-in account, so order history covers the
-- order that led to the account being created.
-- ---------------------------------------------------------------------------

create or replace function public.claim_order(
  p_token text,
  p_region_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_customer_id uuid;
  v_region_code text;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
  end if;

  select orders.id, orders.customer_id, restaurants.region_code
  into v_order_id, v_customer_id, v_region_code
  from public.orders
  join public.restaurants on restaurants.id = orders.restaurant_id
  where orders.tracking_token = btrim(coalesce(p_token, ''))
  for update of orders;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_region_code <> p_region_code then
    raise exception 'REGION_MISMATCH:%:%', v_region_code, p_region_code
      using errcode = 'P0001';
  end if;

  if v_customer_id is not null and v_customer_id <> auth.uid() then
    raise exception 'ORDER_ALREADY_CLAIMED' using errcode = 'P0001';
  end if;

  if v_customer_id is null then
    update public.orders
    set customer_id = auth.uid()
    where id = v_order_id;
  end if;

  return public.order_payload(v_order_id);
end;
$$;

revoke all on function public.claim_order(text, text) from public;
grant execute on function public.claim_order(text, text) to authenticated;
