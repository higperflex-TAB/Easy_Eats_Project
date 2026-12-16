-- Customer order tracking.
--
-- A guest order returns a private tracking token. `track_order(token)` lets the
-- placing device follow that one order without an account, and without granting
-- anyone read access to the orders table. Tokens are random, unique, and only
-- leave the database in the payload returned to the caller that placed the order
-- (or to its staff, who can already read the whole order).

alter table public.orders
  add column if not exists tracking_token text;

update public.orders
set tracking_token = replace(gen_random_uuid()::text, '-', '')
where tracking_token is null;

alter table public.orders
  alter column tracking_token set default replace(gen_random_uuid()::text, '-', '');

alter table public.orders
  alter column tracking_token set not null;

create unique index if not exists orders_tracking_token_idx
  on public.orders (tracking_token);

-- Same payload as before, plus the tracking token. place_order() returns
-- order_payload(), so the placing client receives the token automatically.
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
    'tracking_token', orders.tracking_token,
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

-- Looks up exactly one order by its tracking token. Unknown, empty, or short
-- tokens are indistinguishable, so probing reveals nothing about existing orders.
create or replace function public.track_order(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
begin
  if p_token is null or length(btrim(p_token)) < 16 then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  select orders.id
  into v_order_id
  from public.orders
  where orders.tracking_token = btrim(p_token);

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  return public.order_payload(v_order_id);
end;
$$;

revoke all on function public.order_payload(uuid) from public;
revoke all on function public.track_order(text) from public;

grant execute on function public.track_order(text) to anon, authenticated;

comment on column public.orders.tracking_token is
  'Private receipt token that lets the placing device follow its own order without an account.';
