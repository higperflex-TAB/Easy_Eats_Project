-- Include the active region in order payloads so customer history and tracking
-- can retain the region boundary without relying only on client state.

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
    'region_code', restaurants.region_code,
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
    'completed_at', orders.completed_at,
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
