-- Kitchen re-alerts.
--
-- restaurant_settings.re_alert_every_seconds used to be a stored preference that
-- nothing read. Every minute, enqueue_order_re_alerts() now queues another
-- kitchen alert for each order that is still unaccepted, until the acceptance
-- deadline passes (expire_stale_orders() then closes the order).
--
-- Alerts stay in notification_outbox so the push worker remains the only thing
-- that talks to Expo.

begin;

-- The re-alert check looks up the last alert per order; keep that cheap even as
-- the outbox fills with history.
create index if not exists notification_outbox_order_event_idx
  on public.notification_outbox (order_id, event, created_at desc);

create or replace function public.enqueue_order_re_alerts()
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
    select
      orders.id,
      orders.short_code,
      orders.total_ngwee,
      restaurant_settings.re_alert_every_seconds
    from public.orders
    join public.restaurant_settings
      on restaurant_settings.restaurant_id = orders.restaurant_id
    where orders.status = 'placed'
      and orders.placed_at is not null
      -- Stop once the acceptance deadline has passed; expiry owns that edge.
      and orders.placed_at
        + make_interval(secs => restaurant_settings.accept_deadline_seconds) > now()
      and now() - orders.placed_at
        >= make_interval(secs => restaurant_settings.re_alert_every_seconds)
      and not exists (
        select 1
        from public.notification_outbox
        where notification_outbox.order_id = orders.id
          and notification_outbox.event in ('order.placed', 'order.re_alert')
          and notification_outbox.created_at
            > now() - make_interval(secs => restaurant_settings.re_alert_every_seconds)
      )
    for update of orders skip locked
  loop
    insert into public.notification_outbox (order_id, recipient_role, event, payload)
    values (
      v_order.id,
      'restaurant',
      'order.re_alert',
      jsonb_build_object(
        'orderId', v_order.id,
        'shortCode', v_order.short_code,
        'totalNgwee', v_order.total_ngwee,
        'reAlertEverySeconds', v_order.re_alert_every_seconds
      )
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.enqueue_order_re_alerts()
  from public, anon, authenticated;
grant execute on function public.enqueue_order_re_alerts()
  to service_role;

-- Same conditional scheduling used for order expiry: only when pg_cron exists.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (select 1 from cron.job where jobname = 'quickeats-order-re-alerts') then
      perform cron.schedule(
        'quickeats-order-re-alerts',
        '* * * * *',
        'select public.enqueue_order_re_alerts()'
      );
    end if;
  end if;
end
$$;

comment on function public.enqueue_order_re_alerts() is
  'Queues a kitchen re-alert for each unaccepted order whose re_alert_every_seconds has elapsed.';

commit;
