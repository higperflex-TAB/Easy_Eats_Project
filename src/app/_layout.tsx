import { Stack } from 'expo-router';
import { QuickEatsProvider } from '../context/QuickEatsContext';

export default function RootLayout() {
  return (
    <QuickEatsProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </QuickEatsProvider>
  );
}
