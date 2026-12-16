-- Order completion and staff-triggered expiry.
--
-- `completed` closes the loop at the counter: staff press "Handed over" when the
-- food leaves the restaurant, whether a courier or the customer takes it. The
-- order leaves the active queue and stays in history and the audit trail.
--
-- The second half of this migration makes `expire_stale_orders()` reachable
-- without pg_cron: a signed-in staff account can expire only the stale `placed`
-- orders belonging to restaurants it is a member of, and the portal calls that
-- when it refreshes the queue. The global function stays available for a
-- scheduler.

alter table public.orders
  add column if not exists completed_at timestamptz;

-- Same payload as before, plus the completion timestamp.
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

-- Adds the `ready -> completed` transition. Everything else is unchanged:
-- rejection still needs a reason, and illegal jumps are still refused.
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
  elsif p_next = 'completed' then
    v_allowed := v_order.status = 'ready';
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
    completed_at = case when p_next = 'completed' then v_now else completed_at end,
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

-- Expires unacknowledged orders. A null restaurant id means every restaurant
-- (scheduler path); otherwise only that restaurant is touched.
create or replace function public.expire_stale_orders_for(p_restaurant_id uuid)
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
      and (p_restaurant_id is null or orders.restaurant_id = p_restaurant_id)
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

-- Unchanged behaviour for the scheduler: every restaurant's stale orders.
create or replace function public.expire_stale_orders()
returns integer
language sql
security definer
set search_path = public
as $$
  select public.expire_stale_orders_for(null);
$$;

-- Staff-triggered expiry, limited to restaurants the caller belongs to. This is
-- the no-scheduler fallback: the portal calls it when the queue refreshes.
create or replace function public.expire_my_restaurant_orders()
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

  for v_membership in
    select restaurant_id
    from public.restaurant_members
    where user_id = auth.uid()
  loop
    v_count := v_count + public.expire_stale_orders_for(v_membership.restaurant_id);
  end loop;

  return v_count;
end;
$$;

revoke all on function public.expire_stale_orders_for(uuid) from public;
revoke all on function public.expire_stale_orders() from public;
revoke all on function public.expire_my_restaurant_orders() from public;

-- Only signed-in staff may trigger expiry, and only for their own restaurants.
grant execute on function public.expire_my_restaurant_orders() to authenticated;

comment on column public.orders.completed_at is
  'When staff confirmed the order left the counter. Set only by advance_order_status().';
comment on function public.expire_my_restaurant_orders() is
  'Expires stale placed orders for the calling staff account''s restaurants.';
