import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

export function setupNotificationHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureAndroidChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('deliveries', {
      name: 'Deliveries',
      importance: AndroidImportance.MAX,
      // Omitting sound uses Android's default; 'default' is treated as a custom filename in SDK 58.
      vibrationPattern: [0, 250, 250, 250],
      enableVibrate: true,
    });
  }
}

export async function registerForPush(): Promise<{
  expoToken: string | null;
  deviceToken: Notifications.DevicePushToken | null;
}> {
  const result = { expoToken: null as string | null, deviceToken: null as Notifications.DevicePushToken | null };
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return result;

  try {
    await ensureAndroidChannel();
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) permission = await Notifications.requestPermissionsAsync();
    if (!permission.granted) {
      console.warn('[push] notification permission not granted');
      return result;
    }
    // Google Play emulators can receive FCM, unlike iOS simulators which have no APNs token.
    if (Platform.OS === 'ios' && !Device.isDevice) {
      console.log('[push] native push tokens unavailable on iOS simulator');
      return result;
    }
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    if (typeof projectId !== 'string' || !projectId) {
      console.warn('[push] EAS project ID missing');
      return result;
    }
    result.deviceToken = await Notifications.getDevicePushTokenAsync();
    result.expoToken = (await Notifications.getExpoPushTokenAsync({ projectId, devicePushToken: result.deviceToken })).data;
    console.log('[push] expo token:', result.expoToken);
  } catch (error) {
    console.warn('[push] registration failed:', error);
  }
  return result;
}
