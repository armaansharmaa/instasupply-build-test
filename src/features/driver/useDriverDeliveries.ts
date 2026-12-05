import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../../lib/supabase';
import type { Delivery } from './api';

export const deliveriesKey = (uid: string | undefined) => ['driver-deliveries', uid];
export function useDriverDeliveries(uid: string | undefined, subscribe = false) {
  const client = useQueryClient();
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [live, setLive] = useState(false);
  const query = useQuery({
    queryKey: deliveriesKey(uid),
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('deliveries')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => {
    if (!uid || !subscribe) return;
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let channel: ReturnType<typeof supabase.channel>;
    const refresh = () => {
      void client.invalidateQueries({ queryKey: deliveriesKey(uid) });
    };
    const connect = () => {
      channel = supabase
        .channel(`driver-deliveries:${uid}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'deliveries', filter: `driver_id=eq.${uid}` },
          (payload) => {
            if (payload.eventType !== 'INSERT' && payload.eventType !== 'UPDATE') return;
            const delivery = payload.new as Delivery;
            const known = client.getQueryData<Delivery[]>(deliveriesKey(uid));
            const isNew =
              delivery.status === 'assigned' &&
              (payload.eventType === 'INSERT' ||
                (!!known && !known.some((item) => item.id === delivery.id)));
            client.setQueryData<Delivery[]>(deliveriesKey(uid), (old) =>
              old ? [delivery, ...old.filter((item) => item.id !== delivery.id)] : [delivery],
            );
            if (isNew) {
              setNewIds((old) => new Set(old).add(delivery.id));
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              const timer = setTimeout(() => {
                timers.delete(timer);
                setNewIds((old) => {
                  const next = new Set(old);
                  next.delete(delivery.id);
                  return next;
                });
              }, 10000);
              timers.add(timer);
            }
          },
        )
        .subscribe((status) => {
          if (!active) return;
          setLive(status === 'SUBSCRIBED');
          if (status === 'SUBSCRIBED') refresh();
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            refresh();
            if (!retry)
              retry = setTimeout(() => {
                retry = undefined;
                void supabase.removeChannel(channel).then(() => {
                  if (active) connect();
                });
              }, 3000);
          }
        });
    };
    connect();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      active = false;
      appState.remove();
      if (retry) clearTimeout(retry);
      timers.forEach(clearTimeout);
      void supabase.removeChannel(channel);
    };
  }, [uid, subscribe, client]);
  return { ...query, newIds, live };
}
