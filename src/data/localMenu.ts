import { activeRegionCode, regions } from '../config/regions';
import type { RegionCode } from '../config/regions';
import { foodCatalog as zambiaFoodCatalog } from './foodCatalog';
import { zimbabweFoodCatalog } from './zimbabweCatalog';
import type { MenuCategory, MenuFoodItem, MenuRestaurant, MenuSnapshot } from './menuTypes';

const restaurantProfiles: Record<
  string,
  { detail: string; rating: string; time: string; description: string; sortOrder: number }
> = {
  KFC: {
    detail: 'Chicken · Fast Food',
    rating: '4.5',
    time: '30–45 min',
    description: "Finger Lickin' Good!",
    sortOrder: 1,
  },
  'Pizza Hut': {
    detail: 'Pizza · Italian',
    rating: '4.7',
    time: '25–40 min',
    description: 'Freshly baked pizza, delivered hot.',
    sortOrder: 2,
  },
  'Chicken Inn': {
    detail: 'Chicken · Grill',
    rating: '4.6',
    time: '20–35 min',
    description: 'Flame-grilled chicken and quick meals.',
    sortOrder: 3,
  },
  "Nando's": {
    detail: 'Chicken · Peri-peri',
    rating: '4.7',
    time: '20–35 min',
    description: 'Flame-grilled chicken with bold peri-peri flavour.',
    sortOrder: 4,
  },
  'The Local Kitchen': {
    detail: 'Local meals · Zimbabwean',
    rating: '4.8',
    time: '25–40 min',
    description: 'Traditional Zimbabwean meals prepared fresh.',
    sortOrder: 5,
  },
  'Pizza Inn': {
    detail: 'Pizza · Fast Food',
    rating: '4.6',
    time: '20–35 min',
    description: 'Hot pizza and classic favourites.',
    sortOrder: 6,
  },
  "Galito's": {
    detail: 'Chicken · Flame-grilled',
    rating: '4.6',
    time: '20–35 min',
    description: 'Flame-grilled chicken and peri-peri sides.',
    sortOrder: 7,
  },
  "Bakers Inn": {
    detail: 'Bakery · Snacks',
    rating: '4.4',
    time: '15–25 min',
    description: 'Fresh pies, rolls, chips, and bakery snacks.',
    sortOrder: 8,
  },
  'Creamy Inn': {
    detail: 'Desserts · Drinks',
    rating: '4.7',
    time: '10–20 min',
    description: 'Milkshakes, soft-serve, and sweet treats.',
    sortOrder: 9,
  },
  'QuickEats Drinks': {
    detail: 'Drinks · Chilled',
    rating: '4.4',
    time: '15–25 min',
    description: 'Cold drinks and refreshments.',
    sortOrder: 4,
  },
  'QuickEats Kitchen': {
    detail: 'Kitchen · Fresh',
    rating: '4.6',
    time: '20–35 min',
    description: 'Fresh pasta, salads, and kitchen favourites.',
    sortOrder: 5,
  },
};

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function categoryRank(name: string, regionCode: RegionCode) {
  const index = regions[regionCode].categories.findIndex((category) => category.name === name);
  return index === -1 ? regions[regionCode].categories.length : index;
}

export function getLocalMenu(regionCode: RegionCode = activeRegionCode): MenuSnapshot {
  const catalog =
    regions[regionCode].catalog === 'zimbabwe'
      ? zimbabweFoodCatalog
      : zambiaFoodCatalog;
  const categoryConfig = regions[regionCode].categories;

  const items: MenuFoodItem[] = catalog.map((item) => ({
    ...item,
    restaurantSlug: slugify(item.restaurant),
  }));

  const restaurantNames = Array.from(new Set(items.map((item) => item.restaurant)));

  const restaurants: MenuRestaurant[] = restaurantNames
    .map((name) => {
      const restaurantItems = items.filter((item) => item.restaurant === name);
      const profile = restaurantProfiles[name] ?? {
        detail: 'Restaurant',
        rating: '4.5',
        time: '25–40 min',
        description: 'Freshly prepared and delivered.',
        sortOrder: 99,
      };

      return {
        id: slugify(name),
        slug: slugify(name),
        name,
        detail: profile.detail,
        rating: profile.rating,
        time: profile.time,
        image: restaurantItems[0]?.image ?? '',
        description: profile.description,
        itemCount: restaurantItems.length,
        // Offers are server-side restaurant data; the offline sample menu has
        // none, so the Offers filter honestly comes back empty without Supabase.
        offerLabel: null,
        sortOrder: profile.sortOrder,
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ sortOrder: _sortOrder, ...restaurant }) => restaurant);

  const categories: MenuCategory[] = categoryConfig
    .filter((category) => items.some((item) => item.category === category.name))
    .map((category) => ({ ...category }))
    .sort((a, b) => categoryRank(a.name, regionCode) - categoryRank(b.name, regionCode));

  return { categories, restaurants, items };
}
