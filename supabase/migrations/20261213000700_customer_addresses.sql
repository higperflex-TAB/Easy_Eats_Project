-- Regional customer addresses.
--
-- Addresses are private to their authenticated owner. All client writes use
-- SECURITY DEFINER RPCs that validate auth.uid(), region_code, and address
-- ownership. Direct table writes are revoked.

create table if not exists public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  region_code text not null check (region_code in ('ZW', 'ZM')),
  label text not null check (length(btrim(label)) between 1 and 60),
  address text not null check (length(btrim(address)) between 1 and 300),
  landmark text check (landmark is null or length(btrim(landmark)) <= 180),
  latitude double precision,
  longitude double precision,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customer_addresses_owner_region_idx
  on public.customer_addresses (user_id, region_code, is_default, updated_at desc);

create or replace function public.set_customer_address_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists customer_addresses_set_updated_at
  on public.customer_addresses;
create trigger customer_addresses_set_updated_at
before update on public.customer_addresses
for each row execute function public.set_customer_address_updated_at();

alter table public.customer_addresses enable row level security;

drop policy if exists "Customers read their own addresses"
  on public.customer_addresses;
create policy "Customers read their own addresses"
on public.customer_addresses
for select
to authenticated
using (user_id = auth.uid());

revoke all on table public.customer_addresses from anon, authenticated;
grant select on table public.customer_addresses to authenticated;

create or replace function public.get_customer_addresses(p_region_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', id,
          'label', label,
          'address', address,
          'landmark', landmark,
          'latitude', latitude,
          'longitude', longitude,
          'is_default', is_default,
          'region_code', region_code
        )
        order by is_default desc, updated_at desc
      )
      from public.customer_addresses
      where user_id = auth.uid()
        and region_code = p_region_code
    ),
    '[]'::jsonb
  );
end;
$$;

create or replace function public.save_customer_address(
  p_address_id uuid,
  p_region_code text,
  p_label text,
  p_address text,
  p_landmark text default null,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_is_default boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_address public.customer_addresses%rowtype;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
  end if;

  if p_label is null or length(btrim(p_label)) = 0 then
    raise exception 'MISSING_ADDRESS_LABEL' using errcode = 'P0001';
  end if;

  if p_address is null or length(btrim(p_address)) = 0 then
    raise exception 'MISSING_ADDRESS' using errcode = 'P0001';
  end if;

  if p_address_id is not null then
    select *
    into v_address
    from public.customer_addresses
    where id = p_address_id
      and user_id = auth.uid()
      and region_code = p_region_code
    for update;

    if not found then
      raise exception 'ADDRESS_NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;

  if coalesce(p_is_default, false) then
    update public.customer_addresses
    set is_default = false
    where user_id = auth.uid()
      and region_code = p_region_code
      and (p_address_id is null or id <> p_address_id);
  end if;

  if p_address_id is null then
    insert into public.customer_addresses (
      user_id,
      region_code,
      label,
      address,
      landmark,
      latitude,
      longitude,
      is_default
    )
    values (
      auth.uid(),
      p_region_code,
      btrim(p_label),
      btrim(p_address),
      nullif(btrim(coalesce(p_landmark, '')), ''),
      p_latitude,
      p_longitude,
      coalesce(p_is_default, false)
    )
    returning * into v_address;
  else
    update public.customer_addresses
    set
      label = btrim(p_label),
      address = btrim(p_address),
      landmark = nullif(btrim(coalesce(p_landmark, '')), ''),
      latitude = p_latitude,
      longitude = p_longitude,
      is_default = coalesce(p_is_default, false)
    where id = p_address_id
      and user_id = auth.uid()
      and region_code = p_region_code
    returning * into v_address;
  end if;

  return jsonb_build_object(
    'id', v_address.id,
    'label', v_address.label,
    'address', v_address.address,
    'landmark', v_address.landmark,
    'latitude', v_address.latitude,
    'longitude', v_address.longitude,
    'is_default', v_address.is_default,
    'region_code', v_address.region_code
  );
end;
$$;

create or replace function public.delete_customer_address(
  p_address_id uuid,
  p_region_code text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted boolean;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  if p_region_code is null or p_region_code not in ('ZW', 'ZM') then
    raise exception 'INVALID_REGION:%', coalesce(p_region_code, 'unknown')
      using errcode = 'P0001';
  end if;

  delete from public.customer_addresses
  where id = p_address_id
    and user_id = auth.uid()
    and region_code = p_region_code
  returning true into v_deleted;

  if coalesce(v_deleted, false) = false then
    raise exception 'ADDRESS_NOT_FOUND' using errcode = 'P0001';
  end if;

  return true;
end;
$$;

revoke all on function public.get_customer_addresses(text) from public;
revoke all on function public.save_customer_address(
  uuid, text, text, text, text, double precision, double precision, boolean
) from public;
revoke all on function public.delete_customer_address(uuid, text) from public;

grant execute on function public.get_customer_addresses(text) to authenticated;
grant execute on function public.save_customer_address(
  uuid, text, text, text, text, double precision, double precision, boolean
) to authenticated;
grant execute on function public.delete_customer_address(uuid, text) to authenticated;
