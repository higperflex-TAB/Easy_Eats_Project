-- QuickEats development backend: menu foundation.
--
-- This migration creates the public menu catalog and read-only RLS policies.
-- Customers may read active restaurants and available menu items; only the
-- service role can write catalog data.

create extension if not exists pgcrypto;

do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'menu_selection'
      and typnamespace = 'public'::regnamespace
  ) then
    execute 'create type public.menu_selection as enum (''single'', ''multiple'')';
  end if;
end
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  cuisine text,
  image_url text,
  rating numeric(2, 1) check (rating is null or (rating >= 0 and rating <= 5)),
  eta_min_minutes integer check (eta_min_minutes is null or eta_min_minutes >= 0),
  eta_max_minutes integer check (eta_max_minutes is null or eta_max_minutes >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint restaurants_eta_order check (
    eta_min_minutes is null
    or eta_max_minutes is null
    or eta_max_minutes >= eta_min_minutes
  )
);

create table if not exists public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  emoji text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  category_id uuid not null references public.menu_categories (id) on delete restrict,
  name text not null,
  description text not null default '',
  base_price_ngwee integer not null check (base_price_ngwee >= 0),
  image_url text,
  is_available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.menu_item_ingredients (
  id uuid primary key default gen_random_uuid(),
  menu_item_id uuid not null references public.menu_items (id) on delete cascade,
  label text not null,
  sort_order integer not null default 0,
  unique (menu_item_id, label)
);

create table if not exists public.menu_option_groups (
  id uuid primary key default gen_random_uuid(),
  menu_item_id uuid not null references public.menu_items (id) on delete cascade,
  key text not null,
  title text not null,
  helper_text text,
  selection public.menu_selection not null default 'single',
  is_required boolean not null default true,
  min_selections integer not null default 0 check (min_selections >= 0),
  max_selections integer check (max_selections is null or max_selections >= 1),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (menu_item_id, key),
  constraint menu_option_groups_selection_limit check (
    max_selections is null or max_selections >= min_selections
  )
);

create table if not exists public.menu_options (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.menu_option_groups (id) on delete cascade,
  key text not null,
  label text not null,
  price_delta_ngwee integer not null default 0,
  is_default boolean not null default false,
  is_available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, key)
);

create index if not exists restaurants_active_sort_idx
  on public.restaurants (is_active, sort_order);

create index if not exists menu_items_restaurant_idx
  on public.menu_items (restaurant_id, sort_order);

create index if not exists menu_items_category_idx
  on public.menu_items (category_id, sort_order);

create index if not exists menu_items_available_idx
  on public.menu_items (is_available, sort_order);

create index if not exists menu_item_ingredients_item_idx
  on public.menu_item_ingredients (menu_item_id, sort_order);

create index if not exists menu_option_groups_item_idx
  on public.menu_option_groups (menu_item_id, sort_order);

create index if not exists menu_options_group_idx
  on public.menu_options (group_id, sort_order);

drop trigger if exists restaurants_set_updated_at on public.restaurants;
create trigger restaurants_set_updated_at
before update on public.restaurants
for each row execute function public.set_updated_at();

drop trigger if exists menu_items_set_updated_at on public.menu_items;
create trigger menu_items_set_updated_at
before update on public.menu_items
for each row execute function public.set_updated_at();

drop trigger if exists menu_option_groups_set_updated_at on public.menu_option_groups;
create trigger menu_option_groups_set_updated_at
before update on public.menu_option_groups
for each row execute function public.set_updated_at();

drop trigger if exists menu_options_set_updated_at on public.menu_options;
create trigger menu_options_set_updated_at
before update on public.menu_options
for each row execute function public.set_updated_at();

alter table public.restaurants enable row level security;
alter table public.menu_categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.menu_item_ingredients enable row level security;
alter table public.menu_option_groups enable row level security;
alter table public.menu_options enable row level security;

drop policy if exists "Active restaurants are publicly readable" on public.restaurants;
create policy "Active restaurants are publicly readable"
on public.restaurants
for select
to anon, authenticated
using (is_active);

drop policy if exists "Menu categories are publicly readable" on public.menu_categories;
create policy "Menu categories are publicly readable"
on public.menu_categories
for select
to anon, authenticated
using (true);

drop policy if exists "Available menu items are publicly readable" on public.menu_items;
create policy "Available menu items are publicly readable"
on public.menu_items
for select
to anon, authenticated
using (
  is_available
  and exists (
    select 1
    from public.restaurants
    where restaurants.id = menu_items.restaurant_id
      and restaurants.is_active
  )
);

drop policy if exists "Ingredients of available items are publicly readable" on public.menu_item_ingredients;
create policy "Ingredients of available items are publicly readable"
on public.menu_item_ingredients
for select
to anon, authenticated
using (
  exists (
    select 1
    from public.menu_items
    where menu_items.id = menu_item_ingredients.menu_item_id
      and menu_items.is_available
  )
);

drop policy if exists "Option groups of available items are publicly readable" on public.menu_option_groups;
create policy "Option groups of available items are publicly readable"
on public.menu_option_groups
for select
to anon, authenticated
using (
  exists (
    select 1
    from public.menu_items
    where menu_items.id = menu_option_groups.menu_item_id
      and menu_items.is_available
  )
);

drop policy if exists "Options of available items are publicly readable" on public.menu_options;
create policy "Options of available items are publicly readable"
on public.menu_options
for select
to anon, authenticated
using (
  exists (
    select 1
    from public.menu_option_groups
    join public.menu_items on menu_items.id = menu_option_groups.menu_item_id
    where menu_option_groups.id = menu_options.group_id
      and menu_items.is_available
  )
);

-- The publishable/anon client is read-only for the entire menu catalog.
revoke all on table public.restaurants from anon, authenticated;
revoke all on table public.menu_categories from anon, authenticated;
revoke all on table public.menu_items from anon, authenticated;
revoke all on table public.menu_item_ingredients from anon, authenticated;
revoke all on table public.menu_option_groups from anon, authenticated;
revoke all on table public.menu_options from anon, authenticated;

grant select on table public.restaurants to anon, authenticated;
grant select on table public.menu_categories to anon, authenticated;
grant select on table public.menu_items to anon, authenticated;
grant select on table public.menu_item_ingredients to anon, authenticated;
grant select on table public.menu_option_groups to anon, authenticated;
grant select on table public.menu_options to anon, authenticated;

comment on table public.restaurants is 'QuickEats development catalog. Seed data is prototype content.';
comment on table public.menu_items is 'Menu items and whole-kwacha prices stored as integer ngwee.';
comment on table public.menu_option_groups is 'Per-item customization groups.';
comment on table public.menu_options is 'Customization choices with integer-ngwee price deltas.';
