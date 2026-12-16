-- The CHECK constraint from 20261215000000 protects the table, but a raw
-- constraint failure reads as "violates check constraint" to the client. This
-- trigger turns the same rule into a named INVALID_PHONE error so the app can
-- say something a customer can act on.

create or replace function public.orders_check_delivery_phone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.customer_phone is not null
    and new.customer_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'INVALID_PHONE'
      using errcode = 'P0001',
            hint = 'Use an international number such as +263771234567.';
  end if;

  return new;
end;
$$;

drop trigger if exists orders_check_delivery_phone on public.orders;

create trigger orders_check_delivery_phone
  before insert or update of customer_phone on public.orders
  for each row
  execute function public.orders_check_delivery_phone();
