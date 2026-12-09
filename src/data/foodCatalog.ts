export type CustomizationOption = {
  id: string;
  label: string;
  priceDelta: number;
};

export type CustomizationGroup = {
  id: string;
  title: string;
  helperText?: string;
  selection: 'single' | 'multiple';
  required: boolean;
  defaultOptionIds?: string[];
  options: CustomizationOption[];
};

export type FoodItem = {
  id: string;
  name: string;
  description: string;
  restaurant: string;
  category: string;
  price: number;
  image: string;
  ingredients: string[];
  customizationGroups: CustomizationGroup[];
};

const chickenImage =
  'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=900&q=85';
const burgerImage =
  'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85';
const pizzaImage =
  'https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?auto=format&fit=crop&w=900&q=85';
const friesImage =
  'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=85';
const saladImage =
  'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&w=900&q=85';
const pastaImage =
  'https://images.unsplash.com/photo-1473093295043-cdd812d0e601?auto=format&fit=crop&w=900&q=85';
const drinkImage =
  'https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=900&q=85';

export const foodCatalog: FoodItem[] = [
  {
    id: 'chicken-meal',
    name: 'Chicken Meal',
    description: 'A crispy chicken piece served with your choice of side.',
    restaurant: 'KFC',
    category: 'Chicken',
    price: 75,
    image: chickenImage,
    ingredients: ['Crispy chicken', 'Seasoned coating', 'Freshly prepared'],
    customizationGroups: [
      {
        id: 'portion',
        title: 'Portion size',
        selection: 'single',
        required: true,
        defaultOptionIds: ['regular'],
        options: [
          { id: 'regular', label: 'Regular · 1 piece', priceDelta: 0 },
          { id: 'large', label: 'Large · 2 pieces', priceDelta: 35 },
        ],
      },
      {
        id: 'flavour',
        title: 'Flavour',
        selection: 'single',
        required: true,
        defaultOptionIds: ['original'],
        options: [
          { id: 'original', label: 'Original', priceDelta: 0 },
          { id: 'bbq', label: 'Smoky BBQ', priceDelta: 0 },
        ],
      },
      {
        id: 'spice',
        title: 'Spice level',
        selection: 'single',
        required: true,
        defaultOptionIds: ['mild'],
        options: [
          { id: 'mild', label: 'Mild', priceDelta: 0 },
          { id: 'medium', label: 'Medium', priceDelta: 0 },
          { id: 'hot', label: 'Hot', priceDelta: 0 },
        ],
      },
      {
        id: 'side',
        title: 'Choose a side',
        helperText: 'Choose one',
        selection: 'single',
        required: true,
        defaultOptionIds: ['fries'],
        options: [
          { id: 'fries', label: 'Seasoned fries', priceDelta: 0 },
          { id: 'coleslaw', label: 'Coleslaw', priceDelta: 0 },
          { id: 'salad', label: 'Garden salad', priceDelta: 5 },
        ],
      },
      {
        id: 'sauces',
        title: 'Sauces',
        helperText: 'Optional',
        selection: 'multiple',
        required: false,
        options: [
          { id: 'bbq-sauce', label: 'Smoky BBQ dip', priceDelta: 5 },
          { id: 'garlic-sauce', label: 'Garlic dip', priceDelta: 5 },
          { id: 'hot-sauce', label: 'Hot sauce', priceDelta: 3 },
        ],
      },
    ],
  },
  {
    id: 'zinger-burger',
    name: 'Zinger Burger',
    description: 'A crispy, juicy burger with fresh lettuce and house sauce.',
    restaurant: 'KFC',
    category: 'Burgers',
    price: 65,
    image: burgerImage,
    ingredients: ['Toasted bun', 'Fresh lettuce', 'Tomato', 'House sauce'],
    customizationGroups: [
      {
        id: 'size',
        title: 'Burger size',
        selection: 'single',
        required: true,
        defaultOptionIds: ['single'],
        options: [
          { id: 'single', label: 'Single', priceDelta: 0 },
          { id: 'double', label: 'Double', priceDelta: 25 },
        ],
      },
      {
        id: 'patty',
        title: 'Choose your patty',
        helperText: 'Choose one',
        selection: 'single',
        required: true,
        defaultOptionIds: ['chicken'],
        options: [
          { id: 'chicken', label: 'Crispy chicken', priceDelta: 0 },
          { id: 'vegetable', label: 'Vegetable patty', priceDelta: 10 },
          { id: 'none', label: 'No patty', priceDelta: -20 },
        ],
      },
      {
        id: 'cheese',
        title: 'Cheese',
        selection: 'single',
        required: true,
        defaultOptionIds: ['no-cheese'],
        options: [
          { id: 'no-cheese', label: 'No cheese', priceDelta: 0 },
          { id: 'cheddar', label: 'Cheddar', priceDelta: 8 },
          { id: 'vegan-cheese', label: 'Plant-based cheese', priceDelta: 10 },
        ],
      },
      {
        id: 'sauce',
        title: 'Sauce',
        selection: 'single',
        required: true,
        defaultOptionIds: ['house'],
        options: [
          { id: 'house', label: 'House sauce', priceDelta: 0 },
          { id: 'bbq', label: 'BBQ sauce', priceDelta: 0 },
          { id: 'no-sauce', label: 'No sauce', priceDelta: 0 },
        ],
      },
      {
        id: 'extras',
        title: 'Extra ingredients',
        helperText: 'Optional · select any',
        selection: 'multiple',
        required: false,
        options: [
          { id: 'avocado', label: 'Avocado', priceDelta: 12 },
          { id: 'jalapenos', label: 'Fresh jalapeños', priceDelta: 5 },
          { id: 'extra-lettuce', label: 'Extra lettuce', priceDelta: 3 },
        ],
      },
    ],
  },
  {
    id: 'bucket-for-two',
    name: 'Bucket for 2',
    description: 'Four pieces of chicken with a side to share.',
    restaurant: 'KFC',
    category: 'Chicken',
    price: 150,
    image: friesImage,
    ingredients: ['4 pieces crispy chicken', 'Seasoned coating'],
    customizationGroups: [
      {
        id: 'portion',
        title: 'Portion size',
        selection: 'single',
        required: true,
        defaultOptionIds: ['two'],
        options: [
          { id: 'two', label: 'For 2 · 4 pieces', priceDelta: 0 },
          { id: 'family', label: 'Family · 8 pieces', priceDelta: 115 },
        ],
      },
      {
        id: 'flavour',
        title: 'Flavour',
        selection: 'single',
        required: true,
        defaultOptionIds: ['original'],
        options: [
          { id: 'original', label: 'Original', priceDelta: 0 },
          { id: 'bbq', label: 'Smoky BBQ', priceDelta: 0 },
        ],
      },
      {
        id: 'spice',
        title: 'Spice level',
        selection: 'single',
        required: true,
        defaultOptionIds: ['mild'],
        options: [
          { id: 'mild', label: 'Mild', priceDelta: 0 },
          { id: 'medium', label: 'Medium', priceDelta: 0 },
          { id: 'hot', label: 'Hot', priceDelta: 0 },
        ],
      },
      {
        id: 'sides',
        title: 'Sides',
        helperText: 'Optional · select any',
        selection: 'multiple',
        required: false,
        options: [
          { id: 'fries', label: 'Extra fries', priceDelta: 18 },
          { id: 'coleslaw', label: 'Coleslaw', priceDelta: 15 },
        ],
      },
      {
        id: 'sauces',
        title: 'Sauces',
        helperText: 'Optional · select any',
        selection: 'multiple',
        required: false,
        options: [
          { id: 'bbq-sauce', label: 'Smoky BBQ dip', priceDelta: 5 },
          { id: 'garlic-sauce', label: 'Garlic dip', priceDelta: 5 },
          { id: 'hot-sauce', label: 'Hot sauce', priceDelta: 3 },
        ],
      },
    ],
  },
  {
    id: 'margherita-pizza',
    name: 'Margherita Pizza',
    description: 'Tomato sauce, mozzarella, and fresh basil on a crisp base.',
    restaurant: 'Pizza Hut',
    category: 'Pizza',
    price: 95,
    image: pizzaImage,
    ingredients: ['Tomato sauce', 'Mozzarella', 'Fresh basil', 'Pizza dough'],
    customizationGroups: [
      {
        id: 'size',
        title: 'Pizza size',
        selection: 'single',
        required: true,
        defaultOptionIds: ['medium'],
        options: [
          { id: 'small', label: 'Small · 9 inch', priceDelta: -20 },
          { id: 'medium', label: 'Medium · 12 inch', priceDelta: 0 },
          { id: 'large', label: 'Large · 14 inch', priceDelta: 35 },
        ],
      },
      {
        id: 'crust',
        title: 'Crust type',
        selection: 'single',
        required: true,
        defaultOptionIds: ['classic'],
        options: [
          { id: 'classic', label: 'Classic', priceDelta: 0 },
          { id: 'thin', label: 'Thin crust', priceDelta: 0 },
          { id: 'gluten-free', label: 'Gluten-free', priceDelta: 18 },
        ],
      },
      {
        id: 'flavour',
        title: 'Flavour',
        selection: 'single',
        required: true,
        defaultOptionIds: ['classic'],
        options: [
          { id: 'classic', label: 'Classic tomato & basil', priceDelta: 0 },
          { id: 'spicy', label: 'Spicy tomato', priceDelta: 0 },
        ],
      },
      {
        id: 'protein-or-vegetables',
        title: 'Extra protein or vegetables',
        helperText: 'Optional · choose one',
        selection: 'single',
        required: false,
        options: [
          { id: 'chicken', label: 'Grilled chicken', priceDelta: 20 },
          { id: 'vegetables', label: 'Roasted vegetables', priceDelta: 12 },
        ],
      },
      {
        id: 'toppings-and-sauces',
        title: 'Extra toppings & sauces',
        helperText: 'Optional · select any',
        selection: 'multiple',
        required: false,
        options: [
          { id: 'cherry-tomatoes', label: 'Cherry tomatoes', priceDelta: 8 },
          { id: 'rocket', label: 'Fresh rocket', priceDelta: 8 },
          { id: 'chilli', label: 'Fresh chilli', priceDelta: 5 },
          { id: 'extra-cheese', label: 'Extra mozzarella', priceDelta: 12 },
          { id: 'garlic-sauce', label: 'Garlic sauce', priceDelta: 5 },
        ],
      },
    ],
  },
  {
    id: 'soft-drink',
    name: 'Soft Drink',
    description: 'A chilled, refreshing drink to go with your meal.',
    restaurant: 'QuickEats Drinks',
    category: 'Drinks',
    price: 15,
    image: drinkImage,
    ingredients: ['Sparkling water', 'Selected soft drink syrup'],
    customizationGroups: [
      {
        id: 'size',
        title: 'Drink size',
        selection: 'single',
        required: true,
        defaultOptionIds: ['bottle'],
        options: [
          { id: 'cup', label: 'Regular cup · 350 ml', priceDelta: -3 },
          { id: 'bottle', label: 'Bottle · 500 ml', priceDelta: 0 },
          { id: 'large-bottle', label: 'Large bottle · 1 litre', priceDelta: 12 },
        ],
      },
      {
        id: 'ice',
        title: 'Ice',
        selection: 'single',
        required: true,
        defaultOptionIds: ['regular-ice'],
        options: [
          { id: 'regular-ice', label: 'Regular ice', priceDelta: 0 },
          { id: 'no-ice', label: 'No ice', priceDelta: 0 },
        ],
      },
      {
        id: 'sugar',
        title: 'Sugar',
        selection: 'single',
        required: true,
        defaultOptionIds: ['regular-sugar'],
        options: [
          { id: 'regular-sugar', label: 'Regular', priceDelta: 0 },
          { id: 'less-sugar', label: 'Less sugar', priceDelta: 0 },
          { id: 'no-sugar', label: 'No sugar', priceDelta: 0 },
        ],
      },
    ],
  },
  {
    id: 'alfredo-pasta',
    name: 'Creamy Alfredo Pasta',
    description: 'Creamy Alfredo sauce tossed with pasta and parmesan.',
    restaurant: 'QuickEats Kitchen',
    category: 'Pasta',
    price: 85,
    image: pastaImage,
    ingredients: ['Pasta', 'Creamy Alfredo sauce', 'Parmesan', 'Parsley'],
    customizationGroups: [
      {
        id: 'portion',
        title: 'Portion size',
        selection: 'single',
        required: true,
        defaultOptionIds: ['regular'],
        options: [
          { id: 'regular', label: 'Regular', priceDelta: 0 },
          { id: 'large', label: 'Large', priceDelta: 25 },
        ],
      },
      {
        id: 'pasta',
        title: 'Pasta type',
        selection: 'single',
        required: true,
        defaultOptionIds: ['penne'],
        options: [
          { id: 'penne', label: 'Penne', priceDelta: 0 },
          { id: 'spaghetti', label: 'Spaghetti', priceDelta: 0 },
          { id: 'fusilli', label: 'Fusilli', priceDelta: 0 },
        ],
      },
      {
        id: 'sauce',
        title: 'Sauce',
        selection: 'single',
        required: true,
        defaultOptionIds: ['alfredo'],
        options: [
          { id: 'alfredo', label: 'Creamy Alfredo', priceDelta: 0 },
          { id: 'tomato', label: 'Tomato & herb', priceDelta: 0 },
          { id: 'spicy-tomato', label: 'Spicy tomato', priceDelta: 5 },
        ],
      },
      {
        id: 'extras',
        title: 'Extra ingredients',
        helperText: 'Optional · select any',
        selection: 'multiple',
        required: false,
        options: [
          { id: 'chicken', label: 'Grilled chicken', priceDelta: 20 },
          { id: 'vegetables', label: 'Roasted vegetables', priceDelta: 12 },
          { id: 'parmesan', label: 'Extra parmesan', priceDelta: 8 },
        ],
      },
    ],
  },
  {
    id: 'garden-salad',
    name: 'Garden Salad',
    description: 'A fresh mix of greens, tomato, cucumber, and crunchy seeds.',
    restaurant: 'QuickEats Kitchen',
    category: 'Salads',
    price: 65,
    image: saladImage,
    ingredients: ['Mixed greens', 'Tomato', 'Cucumber', 'Toasted seeds'],
    customizationGroups: [
      {
        id: 'portion',
        title: 'Portion size',
        selection: 'single',
        required: true,
        defaultOptionIds: ['regular'],
        options: [
          { id: 'regular', label: 'Regular', priceDelta: 0 },
          { id: 'large', label: 'Large', priceDelta: 20 },
        ],
      },
      {
        id: 'dressing',
        title: 'Dressing',
        selection: 'single',
        required: true,
        defaultOptionIds: ['lemon'],
        options: [
          { id: 'lemon', label: 'Lemon vinaigrette', priceDelta: 0 },
          { id: 'ranch', label: 'Ranch', priceDelta: 0 },
          { id: 'no-dressing', label: 'No dressing', priceDelta: 0 },
        ],
      },
      {
        id: 'extras',
        title: 'Add ingredients',
        helperText: 'Optional · select any',
        selection: 'multiple',
        required: false,
        options: [
          { id: 'chicken', label: 'Grilled chicken', priceDelta: 20 },
          { id: 'avocado', label: 'Avocado', priceDelta: 12 },
          { id: 'feta', label: 'Feta cheese', priceDelta: 10 },
          { id: 'olives', label: 'Black olives', priceDelta: 7 },
        ],
      },
    ],
  },
];

export function getFoodItem(itemId: string | undefined) {
  return foodCatalog.find((item) => item.id === itemId);
}
