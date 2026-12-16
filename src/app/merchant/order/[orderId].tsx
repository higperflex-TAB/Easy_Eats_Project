import { useLocalSearchParams } from 'expo-router';
import MerchantOrderDetailScreen from '../../../components/MerchantOrderDetailScreen';

export default function MerchantOrderRoute() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();

  return <MerchantOrderDetailScreen orderId={String(orderId ?? '')} />;
}
