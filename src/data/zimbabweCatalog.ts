import type { FoodItem } from './foodCatalog';

const chickenImage =
  'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=900&q=85';
const burgerImage =
  'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85';
const pizzaImage =
  'https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?auto=format&fit=crop&w=900&q=85';
const localMealImage =
  'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85';
const grillImage =
  'https://images.unsplash.com/photo-1529193591184-b1d58069ecdd?auto=format&fit=crop&w=900&q=85';
const friesImage =
  'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=85';
const wrapImage =
  'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=900&q=85';
const drinkImage =
  'https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=900&q=85';
const dessertImage =
  'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=900&q=85';

const simpleCustomizationGroups = [
  {
    id: 'size',
    title: 'Meal size',
    selection: 'single' as const,
    required: true,
    defaultOptionIds: ['regular'],
    options: [{ id: 'regular', label: 'Regular', priceDelta: 0 }],
  },
];

export const zimbabweFoodCatalog: FoodItem[] = [
  {
    id: 'chicken-inn-2-piecer',
    name: 'Chicken Inn 2-Piecer',
    description: 'Two flame-grilled chicken pieces with a choice of side.',
    restaurant: 'Chicken Inn',
    category: 'Chicken',
    price: 4.5,
    image: chickenImage,
    ingredients: ['Chicken', 'Signature basting', 'Choice of side'],
    customizationGroups: simpleCustomizationGroups,
  },
  {
    id: 'nandos-quarter-chicken',
    name: "Nando's 1/4 Chicken",
    description: 'A quarter chicken with Nando’s peri-peri flavour.',
    restaurant: "Nando's",
    category: 'Chicken',
    price: 6.25,
    image: chickenImage,
    ingredients: ['Chicken', 'Peri-peri sauce', 'Choice of side'],
    customizationGroups: simpleCustomizationGroups,
  },
  {
    id: 'sadza-beef-stew',
    name: 'Sadza & Beef Stew',
    description: 'Traditional sadza with slow-cooked beef stew and greens.',
    restaurant: 'The Local Kitchen',
    category: 'Sadza & Meals',
    price: 6,
    image: localMealImage,
    ingredients: ['Sadza', 'Beef stew', 'Greens'],
    customizationGroups: simpleCustomizationGroups,
  },
  {
    id: 'chicken-inn-burger',
    name: 'Chicken Inn Burger',
    description: 'Crispy chicken burger with fresh salad and house sauce.',
    restaurant: 'Chicken Inn',
    category: 'Burgers',
    price: 4.25,
    image: burgerImage,
    ingredients: ['Chicken patty', 'Bun', 'Lettuce', 'House sauce'],
    customizationGroups: simpleCustomizationGroups,
  },
  {
    id: 'pizza-inn-hawaiian',
    name: 'Pizza Inn Hawaiian',
    description: 'A classic Hawaiian pizza with ham and pineapple.',
    restaurant: 'Pizza Inn',
    category: 'Pizza',
    price: 6.5,
    image: pizzaImage,
    ingredients: ['Pizza base', 'Ham', 'Pineapple', 'Mozzarella'],
    customizationGroups: simpleCustomizationGroups,
  },
  {
    id: 'galitos-flame-grilled-chicken',
    name: 'Flame-Grilled Chicken',
    description: 'Flame-grilled chicken basted in a smoky peri-peri sauce.',
    restaurant: "Galito's",
    category: 'Braai & Grills',
    price: 7,
    image: grillImage,
    ingredients: ['Chicken', 'Peri-peri basting', 'Grill spices'],
    customizationGroups: simpleCustomizationGroups,
  },
  {
    id: 'bakers-inn-loaded-fries',
    name: 'Loaded Fries',
    description: 'Crispy chips topped with cheese sauce and seasoned chicken.',
    restaurant: "Bakers Inn",
    category: 'Chips & Pies',
    price: 3.5,
    image: friesImage,
    ingredients: ['Chips', 'Cheese sauce', 'Seasoned chicken'],
    customizationGroups: simpleCustomizationGroups,
  },
  {
    id: 'kfc-twister',
    name: 'KFC Twister',
    description: 'Crispy chicken, salad, and sauce wrapped in a soft tortilla.',
    restaurant: 'KFC',
    category: 'Wraps',
    price: 4.75,
    image: wrapImage,
    ingredients: ['Chicken', 'Tortilla', 'Lettuce', 'Sauce'],
    customizationGroups: simpleCustomizationGroups,
  },
  {
    id: 'creamy-inn-milkshake',
    name: 'Creamy Inn Milkshake',
    description: 'A thick, creamy milkshake made to order.',
    restaurant: 'Creamy Inn',
    category: 'Drinks & Shakes',
    price: 2.75,
    image: drinkImage,
    ingredients: ['Milk', 'Ice cream', 'Flavour syrup'],
    customizationGroups: simpleCustomizationGroups,
  },
  {
    id: 'creamy-inn-soft-serve',
    name: 'Creamy Inn Soft-Serve',
    description: 'Classic soft-serve ice cream in a crispy cone.',
    restaurant: 'Creamy Inn',
    category: 'Ice Cream',
    price: 2.25,
    image: dessertImage,
    ingredients: ['Vanilla soft-serve', 'Cone'],
    customizationGroups: simpleCustomizationGroups,
  },
];
