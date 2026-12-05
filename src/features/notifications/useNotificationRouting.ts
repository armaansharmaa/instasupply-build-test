import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useEffect } from 'react';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Module-level so a remount (e.g. sign out and back in) doesn't replay a tap that was already handled.
const handledResponses = new Set<string>();

function openDelivery(response: Notifications.NotificationResponse) {
  const request = response.notification.request;
  const deliveryId = request.content.data?.deliveryId;
  if (typeof deliveryId !== 'string' || !UUID.test(deliveryId)) return;
  if (handledResponses.has(request.identifier)) return;
  handledResponses.add(request.identifier);
  router.push(`/delivery/${deliveryId}` as Href);
}

/**
 * Opens the delivery a notification was tapped for.
 *
 * Mount this inside the driver layout, not the root: the driver screens only exist once the auth
 * gate has resolved, and pushing earlier gets overwritten by the gate's redirect. A tap that
 * cold-starts the app (or happens while signed out) is still picked up here via the last response.
 */
export function useNotificationRouting() {
  const lastResponse = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (lastResponse) openDelivery(lastResponse);
  }, [lastResponse]);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(openDelivery);
    return () => subscription.remove();
  }, []);
}
