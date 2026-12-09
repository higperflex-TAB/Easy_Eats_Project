import FoodDetailsScreen from '../../components/FoodDetailsScreen';
import { useLocalSearchParams } from 'expo-router';

export default function FoodDetailsRoute() {
  const { itemId } = useLocalSearchParams<{ itemId: string }>();
  return typeof itemId === 'string' ? <FoodDetailsScreen key={itemId} itemId={itemId} /> : null;
}
