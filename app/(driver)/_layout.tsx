import { Stack } from 'expo-router';
import { DriverDeliveriesProvider } from '../../src/features/driver/DriverDeliveriesProvider';
import { useNotificationRouting } from '../../src/features/notifications/useNotificationRouting';
export default function DriverLayout() {
  useNotificationRouting();

  return (
    <DriverDeliveriesProvider>
      <Stack screenOptions={{ headerShown: false, statusBarStyle: 'dark' }} />
    </DriverDeliveriesProvider>
  );
}
