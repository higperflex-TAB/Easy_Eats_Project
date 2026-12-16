import { supabase } from '../lib/supabase';
import type { RegionCode } from '../config/regions';
import type { CustomizationGroup, CustomizationOption } from './foodCatalog';
import type { MenuCategory, MenuFoodItem, MenuRestaurant, MenuSnapshot } from './menuTypes';

type RestaurantRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  cuisine: string | null;
  image_url: string | null;
  rating: number | string | null;
  eta_min_minutes: number | null;
  eta_max_minutes: number | null;
  offer_label: string | null;
  sort_order: number;
  region_code: RegionCode;
};

type CategoryRow = {
  id: string;
  slug: string;
  name: string;
  emoji: string | null;
  sort_order: number;
  region_code: RegionCode;
};

type IngredientRow = {
  label: string;
  sort_order: number;
};

type OptionRow = {
  key: string;
  label: string;
  price_delta_ngwee: number;
  is_default: boolean;
  is_available: boolean;
  sort_order: number;
};

type OptionGroupRow = {
  key: string;
  title: string;
  helper_text: string | null;
  selection: 'single' | 'multiple';
  is_required: boolean;
  sort_order: number;
  menu_options: OptionRow[] | null;
};

type MenuItemRow = {
  id: string;
  slug: string;
  name: string;
  description: string;
  base_price_ngwee: number;
  image_url: string | null;
  restaurant_id: string;
  category_id: string;
  sort_order: number;
  region_code: RegionCode;
  menu_item_ingredients: IngredientRow[] | null;
  menu_option_groups: OptionGroupRow[] | null;
};

function bySortOrder<T extends { sort_order: number }>(left: T, right: T) {
  return left.sort_order - right.sort_order;
}

function formatEta(minMinutes: number | null, maxMinutes: number | null) {
  if (minMinutes === null || maxMinutes === null) return '25–40 min';
  return `${minMinutes}–${maxMinutes} min`;
}

function toRestaurant(row: RestaurantRow, items: MenuFoodItem[]): MenuRestaurant {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    detail: row.cuisine ?? 'Restaurant',
    rating: row.rating === null ? '4.5' : Number(row.rating).toFixed(1),
    time: formatEta(row.eta_min_minutes, row.eta_max_minutes),
    image: row.image_url ?? items.find((item) => item.restaurantSlug === row.slug)?.image ?? '',
    description: row.description ?? '',
    itemCount: items.filter((item) => item.restaurantSlug === row.slug).length,
    offerLabel: row.offer_label ?? null,
  };
}

function toCustomizationGroup(row: OptionGroupRow): CustomizationGroup | null {
  const availableOptions = (row.menu_options ?? []).filter(
    (option) => option.is_available,
  );

  const options: CustomizationOption[] = availableOptions
    .slice()
    .sort(bySortOrder)
    .map((option) => ({
      id: option.key,
      label: option.label,
      priceDelta: option.price_delta_ngwee / 100,
    }));

  if (options.length === 0) return null;

  const defaultOptionIds = availableOptions
    .filter((option) => option.is_default)
    .map((option) => option.key);

  return {
    id: row.key,
    title: row.title,
    helperText: row.helper_text ?? undefined,
    selection: row.selection,
    required: row.is_required,
    defaultOptionIds: defaultOptionIds.length > 0 ? defaultOptionIds : undefined,
    options,
  };
}

export async function fetchRemoteMenu(regionCode: RegionCode): Promise<MenuSnapshot> {
  if (!supabase) {
    throw new Error('Supabase is not configured. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.');
  }

  const [restaurantsResult, categoriesResult, itemsResult] = await Promise.all([
    supabase
      .from('restaurants')
      .select(
        'id, slug, name, description, cuisine, image_url, rating, eta_min_minutes, eta_max_minutes, offer_label, sort_order, region_code',
      )
      .eq('is_active', true)
      .eq('region_code', regionCode)
      .order('sort_order', { ascending: true }),
    supabase
      .from('menu_categories')
      .select('id, slug, name, emoji, sort_order, region_code')
      .eq('region_code', regionCode)
      .order('sort_order', { ascending: true }),
    supabase
      .from('menu_items')
      .select(
        `
          id,
          slug,
          name,
          description,
          base_price_ngwee,
          image_url,
          restaurant_id,
          category_id,
          sort_order,
          region_code,
          menu_item_ingredients (label, sort_order),
          menu_option_groups (
            key,
            title,
            helper_text,
            selection,
            is_required,
            sort_order,
            menu_options (key, label, price_delta_ngwee, is_default, is_available, sort_order)
          )
        `,
      )
      .eq('is_available', true)
      .eq('region_code', regionCode)
      .order('sort_order', { ascending: true }),
  ]);

  if (restaurantsResult.error) throw restaurantsResult.error;
  if (categoriesResult.error) throw categoriesResult.error;
  if (itemsResult.error) throw itemsResult.error;

  const restaurantRows = (restaurantsResult.data ?? []) as unknown as RestaurantRow[];
  const categoryRows = (categoriesResult.data ?? []) as unknown as CategoryRow[];
  const itemRows = (itemsResult.data ?? []) as unknown as MenuItemRow[];

  const categoryById = new Map(categoryRows.map((category) => [category.id, category]));
  const restaurantById = new Map(restaurantRows.map((restaurant) => [restaurant.id, restaurant]));

  const items: MenuFoodItem[] = itemRows
    .flatMap((row) => {
      const restaurant = restaurantById.get(row.restaurant_id);
      const category = categoryById.get(row.category_id);
      if (!restaurant || !category) return [];

      const customizationGroups = (row.menu_option_groups ?? [])
        .slice()
        .sort(bySortOrder)
        .map(toCustomizationGroup)
        .filter((group): group is CustomizationGroup => group !== null);

      return [
        {
          restaurantSortOrder: restaurant.sort_order,
          itemSortOrder: row.sort_order,
          item: {
            id: row.slug,
            name: row.name,
            description: row.description,
            restaurant: restaurant.name,
            restaurantSlug: restaurant.slug,
            category: category.name,
            price: row.base_price_ngwee / 100,
            image: row.image_url ?? '',
            ingredients: (row.menu_item_ingredients ?? [])
              .slice()
              .sort(bySortOrder)
              .map((ingredient) => ingredient.label),
            customizationGroups,
          } satisfies MenuFoodItem,
        },
      ];
    })
    // Group items by restaurant so the home list matches the local fallback.
    .sort(
      (left, right) =>
        left.restaurantSortOrder - right.restaurantSortOrder ||
        left.itemSortOrder - right.itemSortOrder,
    )
    .map((entry) => entry.item);

  const restaurants: MenuRestaurant[] = restaurantRows
    .map((row) => toRestaurant(row, items))
    .filter((restaurant) => restaurant.itemCount > 0);

  const categories: MenuCategory[] = categoryRows.map((row) => ({
    slug: row.slug,
    name: row.name,
    emoji: row.emoji ?? '🍽️',
  }));

  return { categories, restaurants, items };
}
