import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { TrackingMap } from '../../../src/features/tracking/TrackingMap';
import { AppState, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useAuth } from '../../../src/features/auth/AuthContext';
import {
  advanceDelivery,
  deliveryItems,
  friendlyError,
  type Delivery,
} from '../../../src/features/driver/api';
import { useDriverBattery } from '../../../src/features/driver/battery';
import { useBatteryWarning } from '../../../src/features/driver/useBatteryWarning';
import {
  deliveriesKey,
  useDriverDeliveries,
} from '../../../src/features/driver/useDriverDeliveries';
import {
  requestTrackingPermissions,
  setActiveDelivery,
  startTracking,
  stopTracking,
} from '../../../src/features/tracking/locationTask';
import {
  Banner,
  Button,
  Card,
  Checkbox,
  OfflineBanner,
  Screen,
  Sheet,
  Skeleton,
  StatusPill,
  SwipeToConfirm,
  Text,
  Timeline,
  theme,
} from '../../../src/ui';

export default function DeliveryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const uid = useAuth().session?.user.id;
  const deliveries = useDriverDeliveries(uid, false);
  const delivery = deliveries.data?.find((item) => item.id === id);
  const client = useQueryClient();
  const battery = useDriverBattery().status;
  const warning = useBatteryWarning(id);
  const [busy, setBusy] = useState(false);
  const [locationGranted, setLocationGranted] = useState(false);
  useEffect(() => {
    const check = () => {
      void Location.getForegroundPermissionsAsync()
        .then((permission) => setLocationGranted(permission.granted))
        .catch(() => {});
    };
    check();
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => app.remove();
  }, []);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [locationSheet, setLocationSheet] = useState<'primer' | 'denied' | null>(null);
  const [success, setSuccess] = useState(false);
  const reduced = useReducedMotion();
  const update = (item: Delivery | null) => {
    if (item)
      client.setQueryData<Delivery[]>(deliveriesKey(uid), (old) =>
        old?.map((row) => (row.id === item.id ? item : row)),
      );
    void client.invalidateQueries({ queryKey: deliveriesKey(uid) });
  };
  const confirm = async () => {
    if (!delivery || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      if (delivery.status === 'assigned') {
        if (!(await warning.check())) return;
        update(await advanceDelivery(delivery.id, 'picked_up'));
        await setActiveDelivery(delivery.id);
        setLocationSheet('primer');
      } else if (delivery.status === 'picked_up') {
        update(await advanceDelivery(delivery.id, 'delivered'));
        try {
          await stopTracking();
        } catch {
          setError('Delivery confirmed, but location tracking could not be stopped.');
        }
        setSuccess(true);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    } catch (caught) {
      setError(friendlyError(caught));
      void client.invalidateQueries({ queryKey: deliveriesKey(uid) });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const enableLocation = async () => {
    if (!delivery || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const permission = await requestTrackingPermissions();
      setLocationGranted(permission.foreground.granted);
      if (!permission.foreground.granted || !permission.background?.granted) {
        setLocationSheet('denied');
        return;
      }
      await setActiveDelivery(delivery.id);
      await startTracking(delivery.order_short_code);
      setLocationSheet(null);
    } catch {
      setError('Could not start location tracking. Please try again.');
      setLocationSheet(null);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  return (
    <Screen contentStyle={styles.content}>
      <OfflineBanner />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back to deliveries"
        onPress={() => router.back()}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      >
        <Text variant="lead">‹ Deliveries</Text>
      </Pressable>
      {deliveries.isLoading ? (
        <Skeleton />
      ) : !delivery ? (
        <>
          <Text variant="heading">Delivery unavailable</Text>
          <Text>Check your connection or return to deliveries.</Text>
          <Button title="Try again" onPress={() => void deliveries.refetch()} />
        </>
      ) : (
        <>
          <View style={styles.row}>
            <Text variant="title" style={styles.flex}>
              Delivery
            </Text>
            <StatusPill status={delivery.status} />
          </View>
          <Text variant="mono" style={styles.muted}>
            {delivery.order_short_code}
          </Text>
          {delivery.status === 'cancelled' && (
            <Banner message="Customer cancelled — do not pick up" />
          )}
          {delivery.status === 'picked_up' && battery?.level != null && battery.level < 0.2 && (
            <Banner message="Battery is below 20%. Plug in to keep live tracking running." />
          )}
          {error && <Banner message={error} />}
          {success && (
            <Animated.View entering={reduced ? undefined : FadeInDown}>
              <Card>
                <Text variant="heading">Delivery complete ✓</Text>
                <Text>Nice work. Your delivery has been confirmed.</Text>
              </Card>
            </Animated.View>
          )}
          <Card style={delivery.status === 'cancelled' ? styles.cancelled : undefined}>
            <Text variant="lead">Route</Text>
            <TrackingMap
              pickup={{ latitude: delivery.pickup_lat, longitude: delivery.pickup_lng }}
              dropoff={{ latitude: delivery.dropoff_lat, longitude: delivery.dropoff_lng }}
              showsUserLocation={locationGranted}
              height={220}
            />
            <Text variant="small" style={styles.muted}>
              PICKUP · {delivery.pickup_name}
            </Text>
            <Text>{delivery.pickup_address}</Text>
            <Text variant="small" style={styles.muted}>
              DROPOFF · {delivery.customer_first_name}
            </Text>
            <Text>{delivery.dropoff_address}</Text>
            <Button
              title="Navigate"
              variant="secondary"
              onPress={() => {
                const url =
                  Platform.OS === 'ios'
                    ? `http://maps.apple.com/?daddr=${delivery.dropoff_lat},${delivery.dropoff_lng}`
                    : `https://www.google.com/maps/dir/?api=1&destination=${delivery.dropoff_lat},${delivery.dropoff_lng}`;
                void Linking.openURL(url).catch(() => setError('Could not open maps.'));
              }}
            />
          </Card>
          <ItemsCard key={delivery.id} delivery={delivery} />
          {delivery.notes && (
            <Card>
              <Text variant="lead">Notes</Text>
              <Text>{delivery.notes}</Text>
            </Card>
          )}
          <Card>
            <Text variant="lead">Progress</Text>
            <Timeline
              steps={[
                { label: 'Assigned', date: delivery.assigned_at },
                { label: 'Picked up', date: delivery.picked_up_at },
                { label: 'Delivered', date: delivery.delivered_at },
              ]}
            />
          </Card>
          {(delivery.status === 'assigned' || delivery.status === 'picked_up') && (
            <SwipeToConfirm
              key={delivery.status}
              label={
                delivery.status === 'assigned'
                  ? 'Slide to confirm pickup'
                  : 'Slide to confirm delivery'
              }
              accessibilityLabel={
                delivery.status === 'assigned' ? 'Confirm pickup' : 'Confirm delivery'
              }
              disabled={busy}
              onConfirm={() => void confirm()}
            />
          )}
          {delivery.status === 'picked_up' && (
            <Button
              title="Enable location tracking"
              variant="secondary"
              disabled={busy}
              onPress={() => setLocationSheet('primer')}
            />
          )}
        </>
      )}
      {warning.sheet}
      <Sheet open={!!locationSheet} onClose={() => setLocationSheet(null)}>
        <Text variant="heading">
          {locationSheet === 'denied' ? 'Location access needed' : 'Share your live location'}
        </Text>
        <Text>
          Allow location access all the time so your customer can follow this delivery, even when
          the app is closed.
        </Text>
        {locationSheet === 'denied' ? (
          <Button title="Open settings" onPress={() => void Linking.openSettings()} />
        ) : (
          <Button title="Continue" loading={busy} onPress={() => void enableLocation()} />
        )}
        <Button
          title="Not now"
          variant="secondary"
          disabled={busy}
          onPress={() => setLocationSheet(null)}
        />
      </Sheet>
    </Screen>
  );
}
function ItemsCard({ delivery }: { delivery: Delivery }) {
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const items = deliveryItems(delivery.items_summary);
  return (
    <Card>
      <Text variant="lead">Items for {delivery.customer_first_name}</Text>
      <Text variant="small" style={styles.muted}>
        {checked.size} of {items.length} loaded
      </Text>
      {items.map((item, index) => (
        <Checkbox
          key={`${index}-${item.name}`}
          label={`${item.quantity} × ${item.name}`}
          checked={checked.has(index)}
          onChange={() => {
            setChecked((old) => {
              const next = new Set(old);
              if (next.has(index)) next.delete(index);
              else next.add(index);
              return next;
            });
          }}
        />
      ))}
    </Card>
  );
}
const styles = StyleSheet.create({
  content: { gap: 16, paddingBottom: 40 },
  back: { minHeight: 44, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  muted: { color: theme.colors.muted },
  cancelled: { opacity: 0.6 },
  pressed: { opacity: 0.65 },
});
