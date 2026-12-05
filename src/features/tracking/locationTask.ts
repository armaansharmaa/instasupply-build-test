import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';

export const LOCATION_TASK = 'delivery-location';
export const LAST_FIX_KEY = 'tracking:lastFix';

export type TrackingFix = {
  lat: number;
  lng: number;
  heading: number | null;
  speed: number | null;
  accuracy: number | null;
  timestamp: number;
  receivedAppState: string;
};

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.warn('[tracking] task error:', error);
    return;
  }
  const location = data?.locations?.at(-1);
  if (!location) return;
  const { latitude, longitude, heading, speed, accuracy } = location.coords;
  const fix: TrackingFix = {
    lat: latitude, lng: longitude, heading, speed, accuracy,
    timestamp: location.timestamp, receivedAppState: AppState.currentState ?? 'unknown',
  };
  try {
    await AsyncStorage.setItem(LAST_FIX_KEY, JSON.stringify(fix));
    console.log('[tracking] fix', JSON.stringify(fix));
  } catch (storageError) {
    console.warn('[tracking] could not persist fix:', storageError);
  }
});

export async function requestTrackingPermissions() {
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) return { foreground, background: null };
  const background = await Location.requestBackgroundPermissionsAsync();
  return { foreground, background };
}

export async function startTracking(deliveryShortCode: string) {
  if (Platform.OS === 'web' || !(await TaskManager.isAvailableAsync())) {
    throw new Error('Background location is unavailable on this device.');
  }
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 4000,
    distanceInterval: 10,
    activityType: Location.ActivityType.AutomotiveNavigation,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: `Delivering ${deliveryShortCode}`,
      notificationBody: 'Sharing live location with the customer',
      notificationColor: '#1E9E5A',
      killServiceOnDestroy: false,
    },
  });
}

export async function stopTracking() {
  if (Platform.OS !== 'web' && await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}
