import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../../lib/supabase';
import { ACTIVE_DELIVERY_KEY, stopTracking } from './locationTask';

export function useTrackingCleanup(userId: string | undefined, ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    let active = true;
    const check = async () => {
      try {
        const id = await AsyncStorage.getItem(ACTIVE_DELIVERY_KEY);
        if (!userId || !id) {
          if (active) await stopTracking();
          return;
        }
        const { data, error } = await supabase
          .from('deliveries')
          .select('id')
          .eq('id', id)
          .eq('driver_id', userId)
          .eq('status', 'picked_up')
          .maybeSingle();
        if (!error && !data && active && (await AsyncStorage.getItem(ACTIVE_DELIVERY_KEY)) === id)
          await stopTracking();
      } catch (error) {
        console.warn(
          '[tracking] cleanup failed:',
          error instanceof Error ? error.message : 'unknown error',
        );
      }
    };
    void check();
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    const channel = userId
      ? supabase
          .channel(`tracking-cleanup:${userId}`)
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'deliveries',
              filter: `driver_id=eq.${userId}`,
            },
            (payload) => {
              const status = (payload.new as { status?: string }).status;
              if (status === 'delivered' || status === 'cancelled') void check();
            },
          )
          .subscribe()
      : null;
    return () => {
      active = false;
      app.remove();
      if (channel) void supabase.removeChannel(channel);
    };
  }, [userId, ready]);
}
