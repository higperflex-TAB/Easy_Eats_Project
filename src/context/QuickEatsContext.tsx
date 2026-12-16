import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { activeRegionCode } from '../config/regions';
import type { RegionCode } from '../config/regions';
import type { FoodItem } from '../data/foodCatalog';

export type CartLine = {
  key: string;
  item: FoodItem;
  restaurantSlug: string;
  quantity: number;
  unitPrice: number;
  selectedOptions: string[];
  selectedOptionIds: string[];
  specialInstructions: string;
};

export type DeliveryLocation = {
  regionCode: RegionCode;
  label: string;
  address: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  source: 'gps' | 'manual';
};

type AddCartLineInput = Omit<CartLine, 'key'> & {
  selectedOptionIds: string[];
};

type QuickEatsContextValue = {
  cartLines: CartLine[];
  favoriteRestaurants: string[];
  deliveryLocation: DeliveryLocation | null;
  deliveryLocationError: string | null;
  isFavoriteRestaurant: (slug: string) => boolean;
  toggleFavoriteRestaurant: (slug: string) => void;
  addToCart: (input: AddCartLineInput) => void;
  changeCartQuantity: (key: string, change: number) => void;
  clearCart: () => void;
  saveDeliveryLocation: (location: DeliveryLocation) => Promise<void>;
};

const QuickEatsContext = createContext<QuickEatsContextValue | null>(null);
const DELIVERY_LOCATION_KEY = '@quickeats/delivery-location';

function isDeliveryLocation(value: unknown): value is DeliveryLocation {
  if (!value || typeof value !== 'object') return false;

  const location = value as Partial<DeliveryLocation>;
  return (
    typeof location.label === 'string' &&
    typeof location.address === 'string' &&
    location.regionCode === activeRegionCode &&
    (location.source === 'gps' || location.source === 'manual')
  );
}

export function QuickEatsProvider({ children }: PropsWithChildren) {
  const [cartLines, setCartLines] = useState<CartLine[]>([]);
  const [favoriteRestaurants, setFavoriteRestaurants] = useState<string[]>([]);
  const [deliveryLocation, setDeliveryLocation] = useState<DeliveryLocation | null>(null);
  const [deliveryLocationError, setDeliveryLocationError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const restoreDeliveryLocation = async () => {
      try {
        const storedLocation = await AsyncStorage.getItem(DELIVERY_LOCATION_KEY);
        if (!storedLocation) return;

        const parsedLocation: unknown = JSON.parse(storedLocation);
        if (!isDeliveryLocation(parsedLocation)) {
          throw new Error('Stored delivery location is invalid.');
        }

        if (!cancelled) setDeliveryLocation(parsedLocation);
      } catch {
        if (!cancelled) {
          setDeliveryLocationError(
            'Your saved location could not be restored. Enter a location manually.',
          );
        }
      }
    };

    void restoreDeliveryLocation();
    return () => {
      cancelled = true;
    };
  }, []);

  const isFavoriteRestaurant = (slug: string) => favoriteRestaurants.includes(slug);

  const toggleFavoriteRestaurant = (slug: string) => {
    setFavoriteRestaurants((current) =>
      current.includes(slug)
        ? current.filter((item) => item !== slug)
        : [...current, slug],
    );
  };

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
          restaurantSlug: input.restaurantSlug,
          quantity: input.quantity,
          unitPrice: input.unitPrice,
          selectedOptions: input.selectedOptions,
          selectedOptionIds: [...input.selectedOptionIds].sort(),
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

  const saveDeliveryLocation = async (location: DeliveryLocation) => {
    setDeliveryLocationError(null);

    try {
      await AsyncStorage.setItem(DELIVERY_LOCATION_KEY, JSON.stringify(location));
      setDeliveryLocation(location);
    } catch {
      setDeliveryLocationError(
        'This location could not be saved on this device. Check storage permissions and try again.',
      );
      throw new Error('DELIVERY_LOCATION_SAVE_FAILED');
    }
  };

  return (
    <QuickEatsContext.Provider
      value={{
        cartLines,
        favoriteRestaurants,
        deliveryLocation,
        deliveryLocationError,
        isFavoriteRestaurant,
        toggleFavoriteRestaurant,
        addToCart,
        changeCartQuantity,
        clearCart,
        saveDeliveryLocation,
      }}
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
