import { useLocalSearchParams } from 'expo-router';
import QuickEatsApp from '../../../App';

export default function RestaurantMenuRoute() {
  const { restaurantSlug } = useLocalSearchParams<{ restaurantSlug: string }>();

  return (
    <QuickEatsApp
      key={restaurantSlug}
      screen="restaurant"
      restaurantSlug={typeof restaurantSlug === 'string' ? restaurantSlug : undefined}
    />
  );
}
