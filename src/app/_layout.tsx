import { Stack } from 'expo-router';
import { AddressProvider } from '../context/AddressContext';
import { CustomerProvider } from '../context/CustomerContext';
import { MenuProvider } from '../context/MenuContext';
import { MerchantProvider } from '../context/MerchantContext';
import { QuickEatsProvider } from '../context/QuickEatsContext';
import PushNotificationBridge from '../components/PushNotificationBridge';

export default function RootLayout() {
  return (
    <MenuProvider>
      <QuickEatsProvider>
        <CustomerProvider>
          <AddressProvider>
            <MerchantProvider>
              <PushNotificationBridge />
              <Stack screenOptions={{ headerShown: false }} />
            </MerchantProvider>
          </AddressProvider>
        </CustomerProvider>
      </QuickEatsProvider>
    </MenuProvider>
  );
}
