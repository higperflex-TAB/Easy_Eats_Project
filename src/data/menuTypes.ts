import type { FoodItem } from './foodCatalog';

export type MenuCategory = {
  slug: string;
  name: string;
  emoji: string;
};

export type MenuRestaurant = {
  id: string;
  slug: string;
  name: string;
  detail: string;
  rating: string;
  time: string;
  image: string;
  description: string;
  itemCount: number;
  /** Short customer-facing offer, or null when the restaurant has none. */
  offerLabel: string | null;
};

export type MenuFoodItem = FoodItem & {
  restaurantSlug: string;
};

export type MenuSnapshot = {
  categories: MenuCategory[];
  restaurants: MenuRestaurant[];
  items: MenuFoodItem[];
};

export type MenuStatus = 'loading' | 'ready' | 'error';

export type MenuSource = 'local' | 'remote';
