import '../src/features/tracking/locationTask';

import { Stack, useRootNavigationState } from 'expo-router';

import { setupNotificationHandler } from '../src/features/notifications/register';
import { useNotificationRouting } from '../src/features/notifications/useNotificationRouting';

setupNotificationHandler();

export default function RootLayout() {
  const navigationState = useRootNavigationState();
  useNotificationRouting(!!navigationState?.key);
  return <Stack />;
}
