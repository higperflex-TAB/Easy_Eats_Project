import { createContext, useContext, useState } from 'react';
import type { PropsWithChildren } from 'react';
import type { FoodItem } from '../data/foodCatalog';

export type CartLine = {
  key: string;
  item: FoodItem;
  quantity: number;
  unitPrice: number;
  selectedOptions: string[];
  specialInstructions: string;
};

type AddCartLineInput = Omit<CartLine, 'key'> & {
  selectedOptionIds: string[];
};

type QuickEatsContextValue = {
  cartLines: CartLine[];
  favorite: boolean;
  setFavorite: (favorite: boolean) => void;
  addToCart: (input: AddCartLineInput) => void;
  changeCartQuantity: (key: string, change: number) => void;
  clearCart: () => void;
};

const QuickEatsContext = createContext<QuickEatsContextValue | null>(null);

export function QuickEatsProvider({ children }: PropsWithChildren) {
  const [cartLines, setCartLines] = useState<CartLine[]>([]);
  const [favorite, setFavorite] = useState(false);

  const addToCart = (input: AddCartLineInput) => {
    const configuration = JSON.stringify({
      options: [...input.selectedOptionIds].sort(),
      instructions: input.specialInstructions.trim(),
    });
    const key = `${input.item.id}:${configuration}`;

    setCartLines((current) => {
      const existing = current.find((line) => line.key === key);
      if (existing) {
        return current.map((line) =>
          line.key === key ? { ...line, quantity: line.quantity + input.quantity } : line,
        );
      }

      return [
        ...current,
        {
          key,
          item: input.item,
          quantity: input.quantity,
          unitPrice: input.unitPrice,
          selectedOptions: input.selectedOptions,
          specialInstructions: input.specialInstructions.trim(),
        },
      ];
    });
  };

  const changeCartQuantity = (key: string, change: number) => {
    setCartLines((current) =>
      current
        .map((line) => (line.key === key ? { ...line, quantity: line.quantity + change } : line))
        .filter((line) => line.quantity > 0),
    );
  };

  const clearCart = () => setCartLines([]);

  return (
    <QuickEatsContext.Provider
      value={{ cartLines, favorite, setFavorite, addToCart, changeCartQuantity, clearCart }}
    >
      {children}
    </QuickEatsContext.Provider>
  );
}

export function useQuickEats() {
  const context = useContext(QuickEatsContext);
  if (!context) {
    throw new Error('useQuickEats must be used within a QuickEatsProvider');
  }
  return context;
}
