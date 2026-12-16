-- QuickEats development seed data.
--
-- This data mirrors src/data/foodCatalog.ts so the app has the same menu while
-- the development backend is being introduced. Prices are integer ngwee
-- (K1 = 100 ngwee). Re-running this file updates catalog content while leaving
-- restaurants.is_active and menu_items.is_available / menu_options.is_available
-- untouched for manual testing.

insert into public.restaurants
  (region_code, slug, name, description, cuisine, image_url, rating, eta_min_minutes, eta_max_minutes, sort_order)
values
  (
    'ZM',
    'kfc',
    'KFC',
    'Finger Lickin'' Good!',
    'Chicken · Fast Food',
    'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=900&q=85',
    4.5,
    30,
    45,
    1
  ),
  (
    'ZM',
    'pizza-hut',
    'Pizza Hut',
    'Freshly baked pizza, delivered hot.',
    'Pizza · Italian',
    'https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?auto=format&fit=crop&w=900&q=85',
    4.7,
    25,
    40,
    2
  ),
  (
    'ZM',
    'chicken-inn',
    'Chicken Inn',
    'Flame-grilled chicken and quick meals.',
    'Chicken · Grill',
    'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=85',
    4.6,
    20,
    35,
    3
  ),
  (
    'ZM',
    'quickeats-drinks',
    'QuickEats Drinks',
    'Cold drinks and refreshments.',
    'Drinks · Chilled',
    'https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=900&q=85',
    4.4,
    15,
    25,
    4
  ),
  (
    'ZM',
    'quickeats-kitchen',
    'QuickEats Kitchen',
    'Fresh pasta, salads, and kitchen favourites.',
    'Kitchen · Fresh',
    'https://images.unsplash.com/photo-1473093295043-cdd812d0e601?auto=format&fit=crop&w=900&q=85',
    4.6,
    20,
    35,
    5
  )
on conflict (slug) do update set
  region_code = excluded.region_code,
  name = excluded.name,
  description = excluded.description,
  cuisine = excluded.cuisine,
  image_url = excluded.image_url,
  rating = excluded.rating,
  eta_min_minutes = excluded.eta_min_minutes,
  eta_max_minutes = excluded.eta_max_minutes,
  sort_order = excluded.sort_order;

insert into public.menu_categories (region_code, slug, name, emoji, sort_order)
values
  ('ZM', 'burgers', 'Burgers', '🍔', 1),
  ('ZM', 'pizza', 'Pizza', '🍕', 2),
  ('ZM', 'chicken', 'Chicken', '🍗', 3),
  ('ZM', 'drinks', 'Drinks', '🥤', 4),
  ('ZM', 'pasta', 'Pasta', '🍝', 5),
  ('ZM', 'salads', 'Salads', '🥗', 6)
on conflict (slug) do update set
  region_code = excluded.region_code,
  name = excluded.name,
  emoji = excluded.emoji,
  sort_order = excluded.sort_order;

insert into public.menu_items
  (region_code, slug, restaurant_id, category_id, name, description, base_price_ngwee, image_url, sort_order)
select
  'ZM',
  seed.slug,
  restaurant.id,
  category.id,
  seed.name,
  seed.description,
  seed.base_price_ngwee,
  seed.image_url,
  seed.sort_order
from (
  values
    (
      'chicken-meal',
      'kfc',
      'chicken',
      'Chicken Meal',
      'A crispy chicken piece served with your choice of side.',
      7500,
      'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=900&q=85',
      1
    ),
    (
      'zinger-burger',
      'kfc',
      'burgers',
      'Zinger Burger',
      'A crispy, juicy burger with fresh lettuce and house sauce.',
      6500,
      'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85',
      2
    ),
    (
      'bucket-for-two',
      'kfc',
      'chicken',
      'Bucket for 2',
      'Four pieces of chicken with a side to share.',
      15000,
      'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=85',
      3
    ),
    (
      'margherita-pizza',
      'pizza-hut',
      'pizza',
      'Margherita Pizza',
      'Tomato sauce, mozzarella, and fresh basil on a crisp base.',
      9500,
      'https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?auto=format&fit=crop&w=900&q=85',
      1
    ),
    (
      'soft-drink',
      'quickeats-drinks',
      'drinks',
      'Soft Drink',
      'A chilled, refreshing drink to go with your meal.',
      1500,
      'https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=900&q=85',
      1
    ),
    (
      'alfredo-pasta',
      'quickeats-kitchen',
      'pasta',
      'Creamy Alfredo Pasta',
      'Creamy Alfredo sauce tossed with pasta and parmesan.',
      8500,
      'https://images.unsplash.com/photo-1473093295043-cdd812d0e601?auto=format&fit=crop&w=900&q=85',
      1
    ),
    (
      'garden-salad',
      'quickeats-kitchen',
      'salads',
      'Garden Salad',
      'A fresh mix of greens, tomato, cucumber, and crunchy seeds.',
      6500,
      'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&w=900&q=85',
      2
    )
) as seed (slug, restaurant_slug, category_slug, name, description, base_price_ngwee, image_url, sort_order)
join public.restaurants as restaurant on restaurant.slug = seed.restaurant_slug
join public.menu_categories as category on category.slug = seed.category_slug
on conflict (slug) do update set
  region_code = excluded.region_code,
  restaurant_id = excluded.restaurant_id,
  category_id = excluded.category_id,
  name = excluded.name,
  description = excluded.description,
  base_price_ngwee = excluded.base_price_ngwee,
  image_url = excluded.image_url,
  sort_order = excluded.sort_order;

insert into public.menu_item_ingredients (menu_item_id, label, sort_order)
select item.id, seed.label, seed.sort_order
from (
  values
    ('chicken-meal', 'Crispy chicken', 1),
    ('chicken-meal', 'Seasoned coating', 2),
    ('chicken-meal', 'Freshly prepared', 3),
    ('zinger-burger', 'Toasted bun', 1),
    ('zinger-burger', 'Fresh lettuce', 2),
    ('zinger-burger', 'Tomato', 3),
    ('zinger-burger', 'House sauce', 4),
    ('bucket-for-two', '4 pieces crispy chicken', 1),
    ('bucket-for-two', 'Seasoned coating', 2),
    ('margherita-pizza', 'Tomato sauce', 1),
    ('margherita-pizza', 'Mozzarella', 2),
    ('margherita-pizza', 'Fresh basil', 3),
    ('margherita-pizza', 'Pizza dough', 4),
    ('soft-drink', 'Sparkling water', 1),
    ('soft-drink', 'Selected soft drink syrup', 2),
    ('alfredo-pasta', 'Pasta', 1),
    ('alfredo-pasta', 'Creamy Alfredo sauce', 2),
    ('alfredo-pasta', 'Parmesan', 3),
    ('alfredo-pasta', 'Parsley', 4),
    ('garden-salad', 'Mixed greens', 1),
    ('garden-salad', 'Tomato', 2),
    ('garden-salad', 'Cucumber', 3),
    ('garden-salad', 'Toasted seeds', 4)
) as seed (item_slug, label, sort_order)
join public.menu_items as item on item.slug = seed.item_slug
on conflict (menu_item_id, label) do update set
  sort_order = excluded.sort_order;

insert into public.menu_option_groups
  (menu_item_id, key, title, helper_text, selection, is_required, min_selections, max_selections, sort_order)
select
  item.id,
  seed.key,
  seed.title,
  seed.helper_text,
  seed.selection::public.menu_selection,
  seed.is_required,
  seed.min_selections,
  seed.max_selections,
  seed.sort_order
from (
  values
    ('chicken-meal', 'portion', 'Portion size', null, 'single', true, 1, 1, 1),
    ('chicken-meal', 'flavour', 'Flavour', null, 'single', true, 1, 1, 2),
    ('chicken-meal', 'spice', 'Spice level', null, 'single', true, 1, 1, 3),
    ('chicken-meal', 'side', 'Choose a side', 'Choose one', 'single', true, 1, 1, 4),
    ('chicken-meal', 'sauces', 'Sauces', 'Optional', 'multiple', false, 0, null, 5),
    ('zinger-burger', 'size', 'Burger size', null, 'single', true, 1, 1, 1),
    ('zinger-burger', 'patty', 'Choose your patty', 'Choose one', 'single', true, 1, 1, 2),
    ('zinger-burger', 'cheese', 'Cheese', null, 'single', true, 1, 1, 3),
    ('zinger-burger', 'sauce', 'Sauce', null, 'single', true, 1, 1, 4),
    ('zinger-burger', 'extras', 'Extra ingredients', 'Optional · select any', 'multiple', false, 0, null, 5),
    ('bucket-for-two', 'portion', 'Portion size', null, 'single', true, 1, 1, 1),
    ('bucket-for-two', 'flavour', 'Flavour', null, 'single', true, 1, 1, 2),
    ('bucket-for-two', 'spice', 'Spice level', null, 'single', true, 1, 1, 3),
    ('bucket-for-two', 'sides', 'Sides', 'Optional · select any', 'multiple', false, 0, null, 4),
    ('bucket-for-two', 'sauces', 'Sauces', 'Optional · select any', 'multiple', false, 0, null, 5),
    ('margherita-pizza', 'size', 'Pizza size', null, 'single', true, 1, 1, 1),
    ('margherita-pizza', 'crust', 'Crust type', null, 'single', true, 1, 1, 2),
    ('margherita-pizza', 'flavour', 'Flavour', null, 'single', true, 1, 1, 3),
    ('margherita-pizza', 'protein-or-vegetables', 'Extra protein or vegetables', 'Optional · choose one', 'single', false, 0, 1, 4),
    ('margherita-pizza', 'toppings-and-sauces', 'Extra toppings & sauces', 'Optional · select any', 'multiple', false, 0, null, 5),
    ('soft-drink', 'size', 'Drink size', null, 'single', true, 1, 1, 1),
    ('soft-drink', 'ice', 'Ice', null, 'single', true, 1, 1, 2),
    ('soft-drink', 'sugar', 'Sugar', null, 'single', true, 1, 1, 3),
    ('alfredo-pasta', 'portion', 'Portion size', null, 'single', true, 1, 1, 1),
    ('alfredo-pasta', 'pasta', 'Pasta type', null, 'single', true, 1, 1, 2),
    ('alfredo-pasta', 'sauce', 'Sauce', null, 'single', true, 1, 1, 3),
    ('alfredo-pasta', 'extras', 'Extra ingredients', 'Optional · select any', 'multiple', false, 0, null, 4),
    ('garden-salad', 'portion', 'Portion size', null, 'single', true, 1, 1, 1),
    ('garden-salad', 'dressing', 'Dressing', null, 'single', true, 1, 1, 2),
    ('garden-salad', 'extras', 'Add ingredients', 'Optional · select any', 'multiple', false, 0, null, 3)
) as seed (item_slug, key, title, helper_text, selection, is_required, min_selections, max_selections, sort_order)
join public.menu_items as item on item.slug = seed.item_slug
on conflict (menu_item_id, key) do update set
  title = excluded.title,
  helper_text = excluded.helper_text,
  selection = excluded.selection,
  is_required = excluded.is_required,
  min_selections = excluded.min_selections,
  max_selections = excluded.max_selections,
  sort_order = excluded.sort_order;

insert into public.menu_options
  (group_id, key, label, price_delta_ngwee, is_default, sort_order)
select
  option_group.id,
  seed.key,
  seed.label,
  seed.price_delta_ngwee,
  seed.is_default,
  seed.sort_order
from (
  values
    ('chicken-meal', 'portion', 'regular', 'Regular · 1 piece', 0, true, 1),
    ('chicken-meal', 'portion', 'large', 'Large · 2 pieces', 3500, false, 2),
    ('chicken-meal', 'flavour', 'original', 'Original', 0, true, 1),
    ('chicken-meal', 'flavour', 'bbq', 'Smoky BBQ', 0, false, 2),
    ('chicken-meal', 'spice', 'mild', 'Mild', 0, true, 1),
    ('chicken-meal', 'spice', 'medium', 'Medium', 0, false, 2),
    ('chicken-meal', 'spice', 'hot', 'Hot', 0, false, 3),
    ('chicken-meal', 'side', 'fries', 'Seasoned fries', 0, true, 1),
    ('chicken-meal', 'side', 'coleslaw', 'Coleslaw', 0, false, 2),
    ('chicken-meal', 'side', 'salad', 'Garden salad', 500, false, 3),
    ('chicken-meal', 'sauces', 'bbq-sauce', 'Smoky BBQ dip', 500, false, 1),
    ('chicken-meal', 'sauces', 'garlic-sauce', 'Garlic dip', 500, false, 2),
    ('chicken-meal', 'sauces', 'hot-sauce', 'Hot sauce', 300, false, 3),
    ('zinger-burger', 'size', 'single', 'Single', 0, true, 1),
    ('zinger-burger', 'size', 'double', 'Double', 2500, false, 2),
    ('zinger-burger', 'patty', 'chicken', 'Crispy chicken', 0, true, 1),
    ('zinger-burger', 'patty', 'vegetable', 'Vegetable patty', 1000, false, 2),
    ('zinger-burger', 'patty', 'none', 'No patty', -2000, false, 3),
    ('zinger-burger', 'cheese', 'no-cheese', 'No cheese', 0, true, 1),
    ('zinger-burger', 'cheese', 'cheddar', 'Cheddar', 800, false, 2),
    ('zinger-burger', 'cheese', 'vegan-cheese', 'Plant-based cheese', 1000, false, 3),
    ('zinger-burger', 'sauce', 'house', 'House sauce', 0, true, 1),
    ('zinger-burger', 'sauce', 'bbq', 'BBQ sauce', 0, false, 2),
    ('zinger-burger', 'sauce', 'no-sauce', 'No sauce', 0, false, 3),
    ('zinger-burger', 'extras', 'avocado', 'Avocado', 1200, false, 1),
    ('zinger-burger', 'extras', 'jalapenos', 'Fresh jalapeños', 500, false, 2),
    ('zinger-burger', 'extras', 'extra-lettuce', 'Extra lettuce', 300, false, 3),
    ('bucket-for-two', 'portion', 'two', 'For 2 · 4 pieces', 0, true, 1),
    ('bucket-for-two', 'portion', 'family', 'Family · 8 pieces', 11500, false, 2),
    ('bucket-for-two', 'flavour', 'original', 'Original', 0, true, 1),
    ('bucket-for-two', 'flavour', 'bbq', 'Smoky BBQ', 0, false, 2),
    ('bucket-for-two', 'spice', 'mild', 'Mild', 0, true, 1),
    ('bucket-for-two', 'spice', 'medium', 'Medium', 0, false, 2),
    ('bucket-for-two', 'spice', 'hot', 'Hot', 0, false, 3),
    ('bucket-for-two', 'sides', 'fries', 'Extra fries', 1800, false, 1),
    ('bucket-for-two', 'sides', 'coleslaw', 'Coleslaw', 1500, false, 2),
    ('bucket-for-two', 'sauces', 'bbq-sauce', 'Smoky BBQ dip', 500, false, 1),
    ('bucket-for-two', 'sauces', 'garlic-sauce', 'Garlic dip', 500, false, 2),
    ('bucket-for-two', 'sauces', 'hot-sauce', 'Hot sauce', 300, false, 3),
    ('margherita-pizza', 'size', 'small', 'Small · 9 inch', -2000, false, 1),
    ('margherita-pizza', 'size', 'medium', 'Medium · 12 inch', 0, true, 2),
    ('margherita-pizza', 'size', 'large', 'Large · 14 inch', 3500, false, 3),
    ('margherita-pizza', 'crust', 'classic', 'Classic', 0, true, 1),
    ('margherita-pizza', 'crust', 'thin', 'Thin crust', 0, false, 2),
    ('margherita-pizza', 'crust', 'gluten-free', 'Gluten-free', 1800, false, 3),
    ('margherita-pizza', 'flavour', 'classic', 'Classic tomato & basil', 0, true, 1),
    ('margherita-pizza', 'flavour', 'spicy', 'Spicy tomato', 0, false, 2),
    ('margherita-pizza', 'protein-or-vegetables', 'chicken', 'Grilled chicken', 2000, false, 1),
    ('margherita-pizza', 'protein-or-vegetables', 'vegetables', 'Roasted vegetables', 1200, false, 2),
    ('margherita-pizza', 'toppings-and-sauces', 'cherry-tomatoes', 'Cherry tomatoes', 800, false, 1),
    ('margherita-pizza', 'toppings-and-sauces', 'rocket', 'Fresh rocket', 800, false, 2),
    ('margherita-pizza', 'toppings-and-sauces', 'chilli', 'Fresh chilli', 500, false, 3),
    ('margherita-pizza', 'toppings-and-sauces', 'extra-cheese', 'Extra mozzarella', 1200, false, 4),
    ('margherita-pizza', 'toppings-and-sauces', 'garlic-sauce', 'Garlic sauce', 500, false, 5),
    ('soft-drink', 'size', 'cup', 'Regular cup · 350 ml', -300, false, 1),
    ('soft-drink', 'size', 'bottle', 'Bottle · 500 ml', 0, true, 2),
    ('soft-drink', 'size', 'large-bottle', 'Large bottle · 1 litre', 1200, false, 3),
    ('soft-drink', 'ice', 'regular-ice', 'Regular ice', 0, true, 1),
    ('soft-drink', 'ice', 'no-ice', 'No ice', 0, false, 2),
    ('soft-drink', 'sugar', 'regular-sugar', 'Regular', 0, true, 1),
    ('soft-drink', 'sugar', 'less-sugar', 'Less sugar', 0, false, 2),
    ('soft-drink', 'sugar', 'no-sugar', 'No sugar', 0, false, 3),
    ('alfredo-pasta', 'portion', 'regular', 'Regular', 0, true, 1),
    ('alfredo-pasta', 'portion', 'large', 'Large', 2500, false, 2),
    ('alfredo-pasta', 'pasta', 'penne', 'Penne', 0, true, 1),
    ('alfredo-pasta', 'pasta', 'spaghetti', 'Spaghetti', 0, false, 2),
    ('alfredo-pasta', 'pasta', 'fusilli', 'Fusilli', 0, false, 3),
    ('alfredo-pasta', 'sauce', 'alfredo', 'Creamy Alfredo', 0, true, 1),
    ('alfredo-pasta', 'sauce', 'tomato', 'Tomato & herb', 0, false, 2),
    ('alfredo-pasta', 'sauce', 'spicy-tomato', 'Spicy tomato', 500, false, 3),
    ('alfredo-pasta', 'extras', 'chicken', 'Grilled chicken', 2000, false, 1),
    ('alfredo-pasta', 'extras', 'vegetables', 'Roasted vegetables', 1200, false, 2),
    ('alfredo-pasta', 'extras', 'parmesan', 'Extra parmesan', 800, false, 3),
    ('garden-salad', 'portion', 'regular', 'Regular', 0, true, 1),
    ('garden-salad', 'portion', 'large', 'Large', 2000, false, 2),
    ('garden-salad', 'dressing', 'lemon', 'Lemon vinaigrette', 0, true, 1),
    ('garden-salad', 'dressing', 'ranch', 'Ranch', 0, false, 2),
    ('garden-salad', 'dressing', 'no-dressing', 'No dressing', 0, false, 3),
    ('garden-salad', 'extras', 'chicken', 'Grilled chicken', 2000, false, 1),
    ('garden-salad', 'extras', 'avocado', 'Avocado', 1200, false, 2),
    ('garden-salad', 'extras', 'feta', 'Feta cheese', 1000, false, 3),
    ('garden-salad', 'extras', 'olives', 'Black olives', 700, false, 4)
) as seed (item_slug, group_key, key, label, price_delta_ngwee, is_default, sort_order)
join public.menu_items as item on item.slug = seed.item_slug
join public.menu_option_groups as option_group
  on option_group.menu_item_id = item.id
 and option_group.key = seed.group_key
on conflict (group_id, key) do update set
  label = excluded.label,
  price_delta_ngwee = excluded.price_delta_ngwee,
  is_default = excluded.is_default,
  sort_order = excluded.sort_order;

-- Restaurant operating settings and development staff invite codes.
--
-- Settings use "do nothing" on conflict so a pause toggled in the merchant app
-- survives re-seeding. Invite codes are development-only credentials; replace
-- or delete them before any real deployment.
insert into public.restaurant_settings
  (restaurant_id, is_accepting_orders, auto_accept, accept_deadline_seconds, prep_time_minutes, re_alert_every_seconds, max_active_orders, delivery_fee_ngwee)
select
  restaurant.id,
  true,
  seed.auto_accept,
  seed.accept_deadline_seconds,
  seed.prep_time_minutes,
  seed.re_alert_every_seconds,
  seed.max_active_orders,
  1500
from (
  values
    ('kfc', true, 120, 15, 45, 30),
    ('pizza-hut', false, 240, 25, 60, 20),
    ('chicken-inn', false, 180, 20, 60, 20),
    ('quickeats-drinks', true, 90, 5, 30, 40),
    ('quickeats-kitchen', false, 240, 20, 60, 20)
) as seed (restaurant_slug, auto_accept, accept_deadline_seconds, prep_time_minutes, re_alert_every_seconds, max_active_orders)
join public.restaurants as restaurant on restaurant.slug = seed.restaurant_slug
on conflict (restaurant_id) do nothing;

insert into public.restaurant_staff_invites (code, restaurant_id, role)
select seed.code, restaurant.id, seed.role
from (
  values
    ('KFC-DEV-01', 'kfc', 'manager'),
    ('PIZZA-DEV-01', 'pizza-hut', 'manager'),
    ('INN-DEV-01', 'chicken-inn', 'manager'),
    ('DRINKS-DEV-01', 'quickeats-drinks', 'manager'),
    ('KITCHEN-DEV-01', 'quickeats-kitchen', 'manager')
) as seed (code, restaurant_slug, role)
join public.restaurants as restaurant on restaurant.slug = seed.restaurant_slug
on conflict (code) do update set
  restaurant_id = excluded.restaurant_id,
  role = excluded.role,
  expires_at = null;

-- Zimbabwe catalog (ZW). The existing rows above remain Zambia (ZM).
--
-- These slugs are deliberately prefixed with "zw-" so ZM and ZW can coexist
-- in the same Supabase project without changing the existing ZM checkout.
insert into public.restaurants
  (region_code, slug, name, description, cuisine, image_url, rating, eta_min_minutes, eta_max_minutes, sort_order)
values
  ('ZW', 'zw-kfc', 'KFC', 'Finger Lickin'' Good!', 'Chicken · Fast Food',
   'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=900&q=85',
   4.5, 30, 45, 1),
  ('ZW', 'zw-chicken-inn', 'Chicken Inn', 'Flame-grilled chicken and quick meals.',
   'Chicken · Grill',
   'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=85',
   4.6, 20, 35, 2),
  ('ZW', 'zw-nandos', 'Nando''s', 'Flame-grilled chicken with bold peri-peri flavour.',
   'Chicken · Peri-peri',
   'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=900&q=85',
   4.7, 20, 35, 3),
  ('ZW', 'zw-local-kitchen', 'The Local Kitchen', 'Traditional Zimbabwean meals prepared fresh.',
   'Local meals · Zimbabwean',
   'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85',
   4.8, 25, 40, 4),
  ('ZW', 'zw-pizza-inn', 'Pizza Inn', 'Hot pizza and classic favourites.', 'Pizza · Fast Food',
   'https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?auto=format&fit=crop&w=900&q=85',
   4.6, 20, 35, 5),
  ('ZW', 'zw-galitos', 'Galito''s', 'Flame-grilled chicken and peri-peri sides.',
   'Chicken · Flame-grilled',
   'https://images.unsplash.com/photo-1529193591184-b1d58069ecdd?auto=format&fit=crop&w=900&q=85',
   4.6, 20, 35, 6),
  ('ZW', 'zw-bakers-inn', 'Bakers Inn', 'Fresh pies, rolls, chips, and bakery snacks.',
   'Bakery · Snacks',
   'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=85',
   4.4, 15, 25, 7),
  ('ZW', 'zw-creamy-inn', 'Creamy Inn', 'Milkshakes, soft-serve, and sweet treats.',
   'Desserts · Drinks',
   'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=900&q=85',
   4.7, 10, 20, 8)
on conflict (slug) do update set
  region_code = excluded.region_code,
  name = excluded.name,
  description = excluded.description,
  cuisine = excluded.cuisine,
  image_url = excluded.image_url,
  rating = excluded.rating,
  eta_min_minutes = excluded.eta_min_minutes,
  eta_max_minutes = excluded.eta_max_minutes,
  sort_order = excluded.sort_order;

insert into public.menu_categories (region_code, slug, name, emoji, sort_order)
values
  ('ZW', 'zw-chicken', 'Chicken', '🍗', 1),
  ('ZW', 'zw-sadza-meals', 'Sadza & Meals', '🍲', 2),
  ('ZW', 'zw-burgers', 'Burgers', '🍔', 3),
  ('ZW', 'zw-pizza', 'Pizza', '🍕', 4),
  ('ZW', 'zw-braai-grills', 'Braai & Grills', '🥩', 5),
  ('ZW', 'zw-chips-pies', 'Chips & Pies', '🍟', 6),
  ('ZW', 'zw-wraps', 'Wraps', '🌯', 7),
  ('ZW', 'zw-drinks-shakes', 'Drinks & Shakes', '🥤', 8),
  ('ZW', 'zw-ice-cream', 'Ice Cream', '🍦', 9)
on conflict (slug) do update set
  region_code = excluded.region_code,
  name = excluded.name,
  emoji = excluded.emoji,
  sort_order = excluded.sort_order;

insert into public.menu_items
  (region_code, slug, restaurant_id, category_id, name, description, base_price_ngwee, image_url, sort_order)
select
  'ZW',
  seed.slug,
  restaurant.id,
  category.id,
  seed.name,
  seed.description,
  seed.base_price_ngwee,
  seed.image_url,
  seed.sort_order
from (
  values
    ('zw-chicken-inn-2-piecer', 'zw-chicken-inn', 'zw-chicken',
     'Chicken Inn 2-Piecer', 'Two flame-grilled chicken pieces with a choice of side.',
     450, 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=900&q=85', 1),
    ('zw-nandos-quarter-chicken', 'zw-nandos', 'zw-chicken',
     'Nando''s 1/4 Chicken', 'A quarter chicken with Nando''s peri-peri flavour.',
     625, 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=900&q=85', 2),
    ('zw-sadza-beef-stew', 'zw-local-kitchen', 'zw-sadza-meals',
     'Sadza & Beef Stew', 'Traditional sadza with slow-cooked beef stew and greens.',
     600, 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85', 1),
    ('zw-chicken-inn-burger', 'zw-chicken-inn', 'zw-burgers',
     'Chicken Inn Burger', 'Crispy chicken burger with fresh salad and house sauce.',
     425, 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85', 1),
    ('zw-pizza-inn-hawaiian', 'zw-pizza-inn', 'zw-pizza',
     'Pizza Inn Hawaiian', 'A classic Hawaiian pizza with ham and pineapple.',
     650, 'https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?auto=format&fit=crop&w=900&q=85', 1),
    ('zw-galitos-flame-grilled-chicken', 'zw-galitos', 'zw-braai-grills',
     'Flame-Grilled Chicken', 'Flame-grilled chicken basted in smoky peri-peri sauce.',
     700, 'https://images.unsplash.com/photo-1529193591184-b1d58069ecdd?auto=format&fit=crop&w=900&q=85', 1),
    ('zw-bakers-inn-loaded-fries', 'zw-bakers-inn', 'zw-chips-pies',
     'Loaded Fries', 'Crispy chips topped with cheese sauce and seasoned chicken.',
     350, 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=85', 1),
    ('zw-kfc-twister', 'zw-kfc', 'zw-wraps',
     'KFC Twister', 'Crispy chicken, salad, and sauce wrapped in a soft tortilla.',
     475, 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=900&q=85', 1),
    ('zw-creamy-inn-milkshake', 'zw-creamy-inn', 'zw-drinks-shakes',
     'Creamy Inn Milkshake', 'A thick, creamy milkshake made to order.',
     275, 'https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=900&q=85', 1),
    ('zw-creamy-inn-soft-serve', 'zw-creamy-inn', 'zw-ice-cream',
     'Creamy Inn Soft-Serve', 'Classic soft-serve ice cream in a crispy cone.',
     225, 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=900&q=85', 1)
) as seed (slug, restaurant_slug, category_slug, name, description, base_price_ngwee, image_url, sort_order)
join public.restaurants as restaurant on restaurant.slug = seed.restaurant_slug
join public.menu_categories as category on category.slug = seed.category_slug
on conflict (slug) do update set
  region_code = excluded.region_code,
  restaurant_id = excluded.restaurant_id,
  category_id = excluded.category_id,
  name = excluded.name,
  description = excluded.description,
  base_price_ngwee = excluded.base_price_ngwee,
  image_url = excluded.image_url,
  sort_order = excluded.sort_order;

insert into public.menu_item_ingredients (menu_item_id, label, sort_order)
select item.id, seed.label, seed.sort_order
from (
  values
    ('zw-chicken-inn-2-piecer', 'Chicken', 1),
    ('zw-chicken-inn-2-piecer', 'Signature basting', 2),
    ('zw-nandos-quarter-chicken', 'Chicken', 1),
    ('zw-nandos-quarter-chicken', 'Peri-peri sauce', 2),
    ('zw-sadza-beef-stew', 'Sadza', 1),
    ('zw-sadza-beef-stew', 'Beef stew', 2),
    ('zw-sadza-beef-stew', 'Greens', 3),
    ('zw-chicken-inn-burger', 'Chicken patty', 1),
    ('zw-chicken-inn-burger', 'Bun', 2),
    ('zw-pizza-inn-hawaiian', 'Pizza base', 1),
    ('zw-pizza-inn-hawaiian', 'Ham', 2),
    ('zw-pizza-inn-hawaiian', 'Pineapple', 3),
    ('zw-galitos-flame-grilled-chicken', 'Chicken', 1),
    ('zw-galitos-flame-grilled-chicken', 'Peri-peri basting', 2),
    ('zw-bakers-inn-loaded-fries', 'Chips', 1),
    ('zw-bakers-inn-loaded-fries', 'Cheese sauce', 2),
    ('zw-kfc-twister', 'Chicken', 1),
    ('zw-kfc-twister', 'Tortilla', 2),
    ('zw-creamy-inn-milkshake', 'Milk', 1),
    ('zw-creamy-inn-milkshake', 'Ice cream', 2),
    ('zw-creamy-inn-soft-serve', 'Vanilla soft-serve', 1),
    ('zw-creamy-inn-soft-serve', 'Cone', 2)
) as seed (item_slug, label, sort_order)
join public.menu_items as item on item.slug = seed.item_slug
on conflict (menu_item_id, label) do update set sort_order = excluded.sort_order;

insert into public.menu_option_groups
  (menu_item_id, key, title, helper_text, selection, is_required, min_selections, max_selections, sort_order)
select item.id, 'meal-size', 'Meal size', 'Choose one', 'single', true, 1, 1, 1
from public.menu_items as item
where item.region_code = 'ZW'
on conflict (menu_item_id, key) do update set
  title = excluded.title,
  helper_text = excluded.helper_text,
  selection = excluded.selection,
  is_required = excluded.is_required,
  min_selections = excluded.min_selections,
  max_selections = excluded.max_selections,
  sort_order = excluded.sort_order;

insert into public.menu_options
  (group_id, key, label, price_delta_ngwee, is_default, sort_order)
select option_group.id, 'regular', 'Regular', 0, true, 1
from public.menu_option_groups as option_group
join public.menu_items as item on item.id = option_group.menu_item_id
where item.region_code = 'ZW'
  and option_group.key = 'meal-size'
on conflict (group_id, key) do update set
  label = excluded.label,
  price_delta_ngwee = excluded.price_delta_ngwee,
  is_default = excluded.is_default,
  sort_order = excluded.sort_order;

insert into public.restaurant_settings
  (restaurant_id, is_accepting_orders, auto_accept, accept_deadline_seconds,
   prep_time_minutes, re_alert_every_seconds, max_active_orders, delivery_fee_ngwee)
select restaurant.id, true, false, 180, 20, 60, 20, 150
from public.restaurants as restaurant
where restaurant.region_code = 'ZW'
on conflict (restaurant_id) do nothing;

insert into public.restaurant_staff_invites (code, restaurant_id, role)
select seed.code, restaurant.id, seed.role
from (
  values
    ('ZW-KFC-DEV-01', 'zw-kfc', 'manager'),
    ('ZW-CHICKEN-INN-DEV-01', 'zw-chicken-inn', 'manager'),
    ('ZW-NANDOS-DEV-01', 'zw-nandos', 'manager'),
    ('ZW-LOCAL-DEV-01', 'zw-local-kitchen', 'manager'),
    ('ZW-PIZZA-DEV-01', 'zw-pizza-inn', 'manager'),
    ('ZW-GALITOS-DEV-01', 'zw-galitos', 'manager'),
    ('ZW-BAKERS-DEV-01', 'zw-bakers-inn', 'manager'),
    ('ZW-CREAMY-DEV-01', 'zw-creamy-inn', 'manager')
) as seed (code, restaurant_slug, role)
join public.restaurants as restaurant on restaurant.slug = seed.restaurant_slug
on conflict (code) do update set
  restaurant_id = excluded.restaurant_id,
  role = excluded.role,
  expires_at = null;
