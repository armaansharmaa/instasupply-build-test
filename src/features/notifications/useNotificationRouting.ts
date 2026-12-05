import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useNotificationRouting(ready: boolean) {
  const lastResponse = Notifications.useLastNotificationResponse();
  const handled = useRef(new Set<string>());
  const pending = useRef<string[]>([]);
  const readyRef = useRef(ready);

  const flush = useCallback(() => {
    if (!readyRef.current) return;
    for (const id of pending.current.splice(0)) {
      router.push(`/(driver)/delivery/${id}` as Href);
    }
  }, []);

  const receive = useCallback((response: Notifications.NotificationResponse) => {
    const request = response.notification.request;
    const id = request.content.data?.deliveryId;
    if (typeof id !== 'string' || !UUID.test(id) || handled.current.has(request.identifier)) return;
    handled.current.add(request.identifier);
    pending.current.push(id);
    flush();
  }, [flush]);

  useEffect(() => {
    readyRef.current = ready;
  }, [ready]);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(receive);
    return () => subscription.remove();
  }, [receive]);

  useEffect(() => {
    if (lastResponse) receive(lastResponse);
  }, [lastResponse, receive]);

  useEffect(() => {
    if (ready) flush();
  }, [ready, flush]);
}
