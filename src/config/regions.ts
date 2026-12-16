export type RegionCode = 'ZW' | 'ZM';

export type RegionCategory = {
  slug: string;
  name: string;
  emoji: string;
};

export type RegionConfig = {
  code: RegionCode;
  name: string;
  currencySymbol: string;
  currencyDecimalPlaces: number;
  deliveryFee: number;
  catalog: 'zimbabwe' | 'zambia';
  categories: RegionCategory[];
  dialCode: string;
};

const zimbabweCategories: RegionCategory[] = [
  { slug: 'chicken', name: 'Chicken', emoji: '🍗' },
  { slug: 'sadza-and-meals', name: 'Sadza & Meals', emoji: '🍲' },
  { slug: 'burgers', name: 'Burgers', emoji: '🍔' },
  { slug: 'pizza', name: 'Pizza', emoji: '🍕' },
  { slug: 'braai-and-grills', name: 'Braai & Grills', emoji: '🥩' },
  { slug: 'chips-and-pies', name: 'Chips & Pies', emoji: '🍟' },
  { slug: 'wraps', name: 'Wraps', emoji: '🌯' },
  { slug: 'drinks-and-shakes', name: 'Drinks & Shakes', emoji: '🥤' },
  { slug: 'ice-cream', name: 'Ice Cream', emoji: '🍦' },
];

const zambiaCategories: RegionCategory[] = [
  { slug: 'burgers', name: 'Burgers', emoji: '🍔' },
  { slug: 'pizza', name: 'Pizza', emoji: '🍕' },
  { slug: 'chicken', name: 'Chicken', emoji: '🍗' },
  { slug: 'drinks', name: 'Drinks', emoji: '🥤' },
  { slug: 'pasta', name: 'Pasta', emoji: '🍝' },
  { slug: 'salads', name: 'Salads', emoji: '🥗' },
];

export const regions: Record<RegionCode, RegionConfig> = {
  ZW: {
    code: 'ZW',
    name: 'Zimbabwe',
    currencySymbol: '$',
    currencyDecimalPlaces: 2,
    deliveryFee: 1.5,
    catalog: 'zimbabwe',
    categories: zimbabweCategories,
    dialCode: '+263',
  },
  ZM: {
    code: 'ZM',
    name: 'Zambia',
    currencySymbol: 'K',
    currencyDecimalPlaces: 0,
    deliveryFee: 15,
    catalog: 'zambia',
    categories: zambiaCategories,
    dialCode: '+260',
  },
};

export const activeRegionCode: RegionCode =
  process.env.EXPO_PUBLIC_ACTIVE_REGION === 'ZM' ? 'ZM' : 'ZW';
export const activeRegion = regions[activeRegionCode];

export function formatCurrency(
  amount: number,
  region: RegionConfig = activeRegion,
) {
  return `${region.currencySymbol}${amount.toFixed(region.currencyDecimalPlaces)}`;
}
