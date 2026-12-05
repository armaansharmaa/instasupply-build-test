import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import { supabase } from '../../lib/supabase';

export const LOCATION_TASK = 'delivery-location';
export const LAST_FIX_KEY = 'tracking:lastFix';
export const ACTIVE_DELIVERY_KEY = 'tracking:activeDelivery';

export type TrackingFix = {
  lat: number;
  lng: number;
  heading: number | null;
  speed: number | null;
  accuracy: number | null;
  timestamp: number;
  receivedAppState: string;
};

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
  LOCATION_TASK,
  async ({ data, error }) => {
    if (error) {
      console.warn('[tracking] task error:', error.message);
      return;
    }
    const location = data?.locations?.at(-1);
    if (!location) return;
    try {
      const { latitude, longitude, heading, speed, accuracy } = location.coords;
      const fix: TrackingFix = {
        lat: latitude,
        lng: longitude,
        heading,
        speed,
        accuracy,
        timestamp: location.timestamp,
        receivedAppState: AppState.currentState ?? 'unknown',
      };
      const deliveryId = await AsyncStorage.getItem(ACTIVE_DELIVERY_KEY);
      void AsyncStorage.setItem(LAST_FIX_KEY, JSON.stringify(fix)).catch(() => {
        console.warn('[tracking] could not persist debug fix');
      });
      if (!deliveryId) return;
      // Generated RPC types mark nullable sensor readings as required numbers.
      const rpc = supabase.rpc.bind(supabase) as unknown as (
        name: 'upsert_driver_location',
        args: {
          p_delivery: string;
          p_lat: number;
          p_lng: number;
          p_heading: number | null;
          p_speed: number | null;
          p_accuracy: number | null;
          p_recorded_at: string;
        },
      ) => PromiseLike<{ error: { message: string } | null }>;
      const result = await rpc('upsert_driver_location', {
        p_delivery: deliveryId,
        p_lat: latitude,
        p_lng: longitude,
        p_heading: heading,
        p_speed: speed,
        p_accuracy: accuracy,
        p_recorded_at: new Date(location.timestamp).toISOString(),
      });
      if (result.error) console.warn('[tracking] location update failed:', result.error.message);
    } catch (caught) {
      console.warn(
        '[tracking] location update failed:',
        caught instanceof Error ? caught.message : 'unknown error',
      );
    }
  },
);

export async function setActiveDelivery(id: string) {
  await AsyncStorage.setItem(ACTIVE_DELIVERY_KEY, id);
}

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

let stopping: Promise<void> | null = null;
export function stopTracking() {
  if (!stopping) {
    stopping = (async () => {
      await AsyncStorage.removeItem(ACTIVE_DELIVERY_KEY);
      if (Platform.OS !== 'web' && (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK))) {
        await Location.stopLocationUpdatesAsync(LOCATION_TASK);
      }
    })().finally(() => {
      stopping = null;
    });
  }
  return stopping;
}
