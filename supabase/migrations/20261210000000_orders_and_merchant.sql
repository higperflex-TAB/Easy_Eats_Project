-- QuickEats development backend: orders and the restaurant (merchant) surface.
--
-- Customer orders become real database rows with server-authoritative pricing.
-- Restaurant staff authenticate with Supabase Auth, join a restaurant with a
-- staff invite code, and move orders through a strict status machine. Clients
-- never write order status directly: only SECURITY DEFINER functions can, so
-- totals, timestamps, and transitions are always enforced by Postgres.

do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'order_status'
      and typnamespace = 'public'::regnamespace
  ) then
    execute 'create type public.order_status as enum (
      ''placed'',
      ''accepted'',
      ''preparing'',
      ''ready'',
      ''rejected'',
      ''cancelled'',
      ''expired''
    )';
  end if;

  if not exists (
    select 1
    from pg_type
    where typname = 'order_actor_role'
      and typnamespace = 'public'::regnamespace
  ) then
    execute 'create type public.order_actor_role as enum (
      ''customer'',
      ''restaurant'',
      ''system''
    )';
  end if;
end
$$;

-- Development repair: an interrupted SQL-editor paste can leave empty, partial
-- skeletons of these tables behind. `create table if not exists` would then
-- silently keep the broken shape, so rebuild any table that is empty AND
-- missing a column this migration relies on. On a clean or populated database
-- this block does nothing.
do $$
declare
  v_table text;
  v_sentinel text;
  v_present boolean;
  v_has_rows boolean;
begin
  for v_table, v_sentinel in
    select *
    from (values
      ('orders', 'idempotency_key'),
      ('order_items', 'options_snapshot'),
      ('order_status_events', 'actor_role'),
      ('notification_outbox', 'available_at'),
      ('restaurant_settings', 'notification_sound'),
      ('restaurant_staff_invites', 'expires_at'),
      ('restaurant_members', 'created_at')
    ) as seed (table_name, sentinel_column)
  loop
    if to_regclass(format('public.%I', v_table)) is null then
      continue;
    end if;

    select exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = v_table
        and column_name = v_sentinel
    )
    into v_present;

    if v_present then
      continue;
    end if;

    execute format('select exists (select 1 from public.%I)', v_table) into v_has_rows;

    if v_has_rows then
      raise exception
        'public.% exists without column % and contains rows; repair it manually before applying this migration',
        v_table,
        v_sentinel;
    end if;

    execute format('drop table public.%I cascade', v_table);
  end loop;
end
$$;

-- Per-restaurant operational settings. These turn "restaurant culture" into
-- configuration: auto-accept vs manual, acceptance deadline, prep time, and how
-- often the kitchen is re-alerted about an unacknowledged order.
create table if not exists public.restaurant_settings (
  restaurant_id uuid primary key references public.restaurants (id) on delete cascade,
  is_accepting_orders boolean not null default true,
  auto_accept boolean not null default false,
  accept_deadline_seconds integer not null default 180
    check (accept_deadline_seconds between 30 and 3600),
  prep_time_minutes integer not null default 20
    check (prep_time_minutes between 1 and 240),
  re_alert_every_seconds integer not null default 60
    check (re_alert_every_seconds between 15 and 900),
  max_active_orders integer not null default 20
    check (max_active_orders between 1 and 500),
  notification_sound boolean not null default true,
  delivery_fee_ngwee integer not null default 1500
    check (delivery_fee_ngwee between 0 and 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Single-use-style invite codes that let a staff account claim a restaurant.
-- Not readable by any client role; only claim_restaurant_staff() reads it.
create table if not exists public.restaurant_staff_invites (
  code text primary key,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  role text not null default 'staff' check (role in ('owner', 'manager', 'staff')),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.restaurant_members (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'staff' check (role in ('owner', 'manager', 'staff')),
  created_at timestamptz not null default now(),
  unique (restaurant_id, user_id)
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  short_code text not null unique,
  restaurant_id uuid not null references public.restaurants (id) on delete restrict,
  customer_id uuid references auth.users (id) on delete set null,
  status public.order_status not null default 'placed',
  subtotal_ngwee integer not null check (subtotal_ngwee >= 0),
  delivery_fee_ngwee integer not null default 0 check (delivery_fee_ngwee >= 0),
  total_ngwee integer not null check (total_ngwee >= 0),
  payment_method text not null default 'cash'
    check (payment_method in ('cash', 'card', 'mobile_money')),
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'refunded')),
  customer_name text,
  customer_phone text,
  delivery_address text not null,
  delivery_notes text,
  idempotency_key text,
  placed_at timestamptz not null default now(),
  estimated_ready_at timestamptz,
  accepted_at timestamptz,
  ready_at timestamptz,
  rejected_at timestamptz,
  rejection_reason text,
  cancelled_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint orders_total_matches_parts check (
    total_ngwee = subtotal_ngwee + delivery_fee_ngwee
  )
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  menu_item_id uuid references public.menu_items (id) on delete set null,
  item_slug text not null,
  item_name text not null,
  quantity integer not null check (quantity between 1 and 99),
  base_price_ngwee integer not null check (base_price_ngwee >= 0),
  options_price_ngwee integer not null default 0,
  unit_price_ngwee integer not null check (unit_price_ngwee >= 0),
  line_total_ngwee integer not null check (line_total_ngwee >= 0),
  options_snapshot jsonb not null default '[]'::jsonb,
  note text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.order_status_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  actor_id uuid references auth.users (id) on delete set null,
  actor_role public.order_actor_role not null default 'system',
  note text,
  created_at timestamptz not null default now()
);

-- Notification outbox: order state changes queue delivery attempts instead of
-- sending push directly from clients or triggers. A worker (Edge Function /
-- pg_cron) drains this table in the push-notification milestone.
create table if not exists public.notification_outbox (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  recipient_role text not null check (recipient_role in ('restaurant', 'customer', 'courier')),
  event text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create unique index if not exists orders_idempotency_key_idx
  on public.orders (idempotency_key)
  where idempotency_key is not null;

create index if not exists orders_restaurant_queue_idx
  on public.orders (restaurant_id, status, placed_at);

create index if not exists orders_customer_idx
  on public.orders (customer_id, placed_at desc);

create index if not exists order_items_order_idx
  on public.order_items (order_id, sort_order);

create index if not exists order_status_events_order_idx
  on public.order_status_events (order_id, created_at);

create index if not exists notification_outbox_pending_idx
  on public.notification_outbox (status, available_at);

create index if not exists restaurant_members_user_idx
  on public.restaurant_members (user_id);

drop trigger if exists restaurant_settings_set_updated_at on public.restaurant_settings;
create trigger restaurant_settings_set_updated_at
before update on public.restaurant_settings
for each row execute function public.set_updated_at();

drop trigger if exists orders_set_updated_at on public.orders;
create trigger orders_set_updated_at
before update on public.orders
for each row execute function public.set_updated_at();

-- Membership check used by RLS. SECURITY DEFINER avoids recursive RLS checks on
-- restaurant_members while still resolving the current auth.uid().
create or replace function public.is_restaurant_member(p_restaurant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.restaurant_members
    where restaurant_members.restaurant_id = p_restaurant_id
      and restaurant_members.user_id = auth.uid()
  );
$$;

create or replace function public.is_restaurant_manager(p_restaurant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.restaurant_members
    where restaurant_members.restaurant_id = p_restaurant_id
      and restaurant_members.user_id = auth.uid()
      and restaurant_members.role in ('owner', 'manager')
  );
$$;

-- Serialised order payload used by place_order() and advance_order_status().
-- Not callable by clients; staff read the order tables through RLS instead.
create or replace function public.order_payload(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', orders.id,
    'short_code', orders.short_code,
    'status', orders.status,
    'restaurant_id', orders.restaurant_id,
    'restaurant_slug', restaurants.slug,
    'restaurant_name', restaurants.name,
    'subtotal_ngwee', orders.subtotal_ngwee,
    'delivery_fee_ngwee', orders.delivery_fee_ngwee,
    'total_ngwee', orders.total_ngwee,
    'payment_method', orders.payment_method,
    'payment_status', orders.payment_status,
    'customer_name', orders.customer_name,
    'customer_phone', orders.customer_phone,
    'delivery_address', orders.delivery_address,
    'delivery_notes', orders.delivery_notes,
    'placed_at', orders.placed_at,
    'estimated_ready_at', orders.estimated_ready_at,
    'accepted_at', orders.accepted_at,
    'ready_at', orders.ready_at,
    'rejection_reason', orders.rejection_reason,
    'items', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', order_items.id,
            'item_slug', order_items.item_slug,
            'item_name', order_items.item_name,
            'quantity', order_items.quantity,
            'unit_price_ngwee', order_items.unit_price_ngwee,
            'line_total_ngwee', order_items.line_total_ngwee,
            'options', order_items.options_snapshot,
            'note', order_items.note
          )
          order by order_items.sort_order
        )
        from public.order_items
        where order_items.order_id = orders.id
      ),
      '[]'::jsonb
    )
  )
  from public.orders
  join public.restaurants on restaurants.id = orders.restaurant_id
  where orders.id = p_order_id;
$$;

-- Creates a real order. The client sends slugs, quantities, and option keys
-- only; every price is recomputed here from the menu catalog.
create or replace function public.place_order(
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

  if p_idempotency_key is not null and length(btrim(p_idempotency_key)) > 0 then
    select *
    into v_existing
    from public.orders
    where idempotency_key = btrim(p_idempotency_key);

    if found then
      return public.order_payload(v_existing.id);
    end if;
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
    nullif(btrim(coalesce(p_idempotency_key, '')), ''),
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

-- Moves an order through the kitchen state machine. Only staff of the order's
-- restaurant may call it, and only legal transitions are accepted.
create or replace function public.advance_order_status(
  p_order_id uuid,
  p_next public.order_status,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_now timestamptz := now();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_allowed boolean := false;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if not public.is_restaurant_member(v_order.restaurant_id) then
    raise exception 'NOT_AUTHORISED' using errcode = 'P0001';
  end if;

  if p_next = 'rejected' then
    if v_note is null then
      raise exception 'REASON_REQUIRED' using errcode = 'P0001';
    end if;
    v_allowed := v_order.status in ('placed', 'accepted');
  elsif p_next = 'accepted' then
    v_allowed := v_order.status = 'placed';
  elsif p_next = 'preparing' then
    v_allowed := v_order.status = 'accepted';
  elsif p_next = 'ready' then
    v_allowed := v_order.status = 'preparing';
  end if;

  if not v_allowed then
    raise exception 'INVALID_TRANSITION:%:%', v_order.status, p_next
      using errcode = 'P0001';
  end if;

  update public.orders
  set
    status = p_next,
    accepted_at = case when p_next = 'accepted' then v_now else accepted_at end,
    ready_at = case when p_next = 'ready' then v_now else ready_at end,
    rejected_at = case when p_next = 'rejected' then v_now else rejected_at end,
    rejection_reason = case when p_next = 'rejected' then v_note else rejection_reason end
  where id = p_order_id;

  insert into public.order_status_events (order_id, from_status, to_status, actor_id, actor_role, note)
  values (p_order_id, v_order.status, p_next, auth.uid(), 'restaurant', v_note);

  insert into public.notification_outbox (order_id, recipient_role, event, payload)
  values (
    p_order_id,
    'customer',
    'order.' || p_next::text,
    jsonb_build_object(
      'orderId', p_order_id,
      'status', p_next,
      'shortCode', v_order.short_code
    )
  );

  return public.order_payload(p_order_id);
end;
$$;

-- Lets a signed-in staff account join a restaurant with an invite code.
create or replace function public.claim_restaurant_staff(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.restaurant_staff_invites%rowtype;
  v_restaurant public.restaurants%rowtype;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  if p_code is null or length(btrim(p_code)) = 0 then
    raise exception 'INVALID_INVITE_CODE' using errcode = 'P0001';
  end if;

  select *
  into v_invite
  from public.restaurant_staff_invites
  where code = upper(btrim(p_code))
    and (expires_at is null or expires_at > now());

  if not found then
    raise exception 'INVALID_INVITE_CODE' using errcode = 'P0001';
  end if;

  select * into v_restaurant from public.restaurants where id = v_invite.restaurant_id;

  insert into public.restaurant_members (restaurant_id, user_id, role)
  values (v_invite.restaurant_id, auth.uid(), v_invite.role)
  on conflict (restaurant_id, user_id) do update set role = excluded.role;

  return jsonb_build_object(
    'restaurantId', v_invite.restaurant_id,
    'restaurantSlug', v_restaurant.slug,
    'restaurantName', v_restaurant.name,
    'role', v_invite.role
  );
end;
$$;

-- Expires orders the restaurant never acknowledged. Meant for pg_cron; safe to
-- run manually from the dashboard or a scheduled Edge Function.
create or replace function public.expire_stale_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_count integer := 0;
begin
  for v_order in
    select orders.id
    from public.orders
    join public.restaurant_settings
      on restaurant_settings.restaurant_id = orders.restaurant_id
    where orders.status = 'placed'
      and orders.placed_at
        < now() - make_interval(secs => restaurant_settings.accept_deadline_seconds)
    for update of orders skip locked
  loop
    update public.orders
    set status = 'expired'
    where id = v_order.id;

    insert into public.order_status_events (order_id, from_status, to_status, actor_role, note)
    values (
      v_order.id,
      'placed',
      'expired',
      'system',
      'No response before the acceptance deadline'
    );

    insert into public.notification_outbox (order_id, recipient_role, event)
    values (v_order.id, 'customer', 'order.expired');

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

alter table public.restaurant_settings enable row level security;
alter table public.restaurant_staff_invites enable row level security;
alter table public.restaurant_members enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_events enable row level security;
alter table public.notification_outbox enable row level security;

drop policy if exists "Restaurant settings are publicly readable" on public.restaurant_settings;
create policy "Restaurant settings are publicly readable"
on public.restaurant_settings
for select
to anon, authenticated
using (true);

drop policy if exists "Restaurant members can update their settings" on public.restaurant_settings;
create policy "Restaurant members can update their settings"
on public.restaurant_settings
for update
to authenticated
using (public.is_restaurant_member(restaurant_id))
with check (public.is_restaurant_member(restaurant_id));

drop policy if exists "Members can read their own memberships" on public.restaurant_members;
create policy "Members can read their own memberships"
on public.restaurant_members
for select
to authenticated
using (user_id = auth.uid());

drop policy if exists "Customers and restaurant staff can read orders" on public.orders;
create policy "Customers and restaurant staff can read orders"
on public.orders
for select
to authenticated
using (
  customer_id = auth.uid()
  or public.is_restaurant_member(restaurant_id)
);

drop policy if exists "Customers and restaurant staff can read order items" on public.order_items;
create policy "Customers and restaurant staff can read order items"
on public.order_items
for select
to authenticated
using (
  exists (
    select 1
    from public.orders
    where orders.id = order_items.order_id
      and (
        orders.customer_id = auth.uid()
        or public.is_restaurant_member(orders.restaurant_id)
      )
  )
);

drop policy if exists "Customers and restaurant staff can read order events" on public.order_status_events;
create policy "Customers and restaurant staff can read order events"
on public.order_status_events
for select
to authenticated
using (
  exists (
    select 1
    from public.orders
    where orders.id = order_status_events.order_id
      and (
        orders.customer_id = auth.uid()
        or public.is_restaurant_member(orders.restaurant_id)
      )
  )
);

-- Orders are created and advanced only through the functions above.
revoke all on table public.restaurant_settings from anon, authenticated;
revoke all on table public.restaurant_staff_invites from anon, authenticated;
revoke all on table public.restaurant_members from anon, authenticated;
revoke all on table public.orders from anon, authenticated;
revoke all on table public.order_items from anon, authenticated;
revoke all on table public.order_status_events from anon, authenticated;
revoke all on table public.notification_outbox from anon, authenticated;

grant select on table public.restaurant_settings to anon, authenticated;
grant update (
  is_accepting_orders,
  auto_accept,
  accept_deadline_seconds,
  prep_time_minutes,
  re_alert_every_seconds,
  max_active_orders,
  notification_sound
) on table public.restaurant_settings to authenticated;
grant select on table public.restaurant_members to authenticated;
grant select on table public.orders to authenticated;
grant select on table public.order_items to authenticated;
grant select on table public.order_status_events to authenticated;

revoke all on function public.is_restaurant_member(uuid) from public;
revoke all on function public.is_restaurant_manager(uuid) from public;
revoke all on function public.order_payload(uuid) from public;
revoke all on function public.place_order(text, jsonb, text, text, text, text, text, text) from public;
revoke all on function public.advance_order_status(uuid, public.order_status, text) from public;
revoke all on function public.claim_restaurant_staff(text) from public;
revoke all on function public.expire_stale_orders() from public;

grant execute on function public.is_restaurant_member(uuid) to anon, authenticated;
grant execute on function public.is_restaurant_manager(uuid) to anon, authenticated;
grant execute on function public.place_order(text, jsonb, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.advance_order_status(uuid, public.order_status, text) to authenticated;
grant execute on function public.claim_restaurant_staff(text) to authenticated;

-- The merchant queue listens to order inserts/updates through Realtime.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'orders'
    ) then
      execute 'alter publication supabase_realtime add table public.orders';
    end if;
  end if;
end
$$;

-- Auto-expiry is only scheduled when pg_cron is available on the project.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (select 1 from cron.job where jobname = 'quickeats-expire-orders') then
      perform cron.schedule(
        'quickeats-expire-orders',
        '* * * * *',
        'select public.expire_stale_orders()'
      );
    end if;
  end if;
end
$$;

comment on table public.orders is 'Customer orders with server-authoritative ngwee totals. Status changes go through advance_order_status().';
comment on table public.order_items is 'Immutable snapshot of ordered items and selected options at placement time.';
comment on table public.order_status_events is 'Append-only order audit trail used for kitchen metrics.';
comment on table public.restaurant_settings is 'Per-restaurant operating rules: auto-accept, deadlines, prep time.';
comment on table public.restaurant_staff_invites is 'Invite codes that link staff accounts to a restaurant. Not client readable.';
comment on table public.notification_outbox is 'Queued notification jobs drained by the push-notification worker.';
