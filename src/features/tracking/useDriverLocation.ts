import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { Database } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';

export type DriverLocation = Database['public']['Tables']['driver_locations']['Row'];

export function useDriverLocation(deliveryId: string | undefined, enabled: boolean) {
  const [location, setLocation] = useState<DriverLocation | null>(null);
  const [liveDelivery, setLiveDelivery] = useState<string | null>(null);
  useEffect(() => {
    if (!deliveryId || !enabled) return;
    let active = true;
    let version = 0;
    const accept = (next: DriverLocation | null) => {
      if (!active) return;
      setLocation((previous) =>
        !next ||
        !previous ||
        next.delivery_id !== previous.delivery_id ||
        next.recorded_at >= previous.recorded_at
          ? next
          : previous,
      );
    };
    const refresh = async () => {
      const requestVersion = ++version;
      const { data, error } = await supabase
        .from('driver_locations')
        .select('*')
        .eq('delivery_id', deliveryId)
        .maybeSingle();
      if (!error && active && requestVersion === version) accept(data);
    };
    const channel = supabase
      .channel(`driver-location:${deliveryId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'driver_locations',
          filter: `delivery_id=eq.${deliveryId}`,
        },
        (payload) => {
          version++;
          if (payload.eventType === 'DELETE') accept(null);
          else accept(payload.new as DriverLocation);
        },
      )
      .subscribe((status) => {
        if (!active) return;
        setLiveDelivery(status === 'SUBSCRIBED' ? deliveryId : null);
        if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')
          void refresh();
      });
    void refresh();
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      active = false;
      app.remove();
      void supabase.removeChannel(channel);
    };
  }, [deliveryId, enabled]);
  return {
    location: enabled && location?.delivery_id === deliveryId ? location : null,
    live: enabled && liveDelivery === deliveryId,
  };
}
