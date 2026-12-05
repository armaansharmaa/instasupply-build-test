import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  View,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useStripe } from '@stripe/stripe-react-native';
import * as Haptics from 'expo-haptics';
import { ArrowLeft } from 'lucide-react-native';
import { useCart } from '../../../src/features/cart/store';
import { TrackingMap } from '../../../src/features/tracking/TrackingMap';
import {
  useDriverLocation,
  type DriverLocation,
} from '../../../src/features/tracking/useDriverLocation';
import {
  cancelOrder,
  createOrder,
  fetchOrder,
  getOrderAttempt,
  saveOrderAttempt,
  type Order,
  type OrderItem,
  type Delivery,
} from '../../../src/features/customer/api';
import { paymentSheetParams } from '../../../src/features/customer/payment';
import { supabase } from '../../../src/lib/supabase';
import { money } from '../../../src/lib/money';
import { Button } from '../../../src/ui/Button';
import {
  Banner,
  Card,
  Loading,
  OfflineBanner,
  PulseDot,
  Sheet,
  StatusPill,
  Timeline,
} from '../../../src/ui';
import { Screen } from '../../../src/ui/Screen';
import { Text } from '../../../src/ui/Text';
import { theme } from '../../../src/ui/theme';

export default function OrderDetail() {
  const { id, confirming, paymentError } = useLocalSearchParams<{
    id: string;
    confirming?: string;
    paymentError?: string;
  }>();
  const router = useRouter();
  const stripe = useStripe();
  const [live, setLive] = useState(false);
  const [error, setError] = useState(
    paymentError === '1' ? 'Payment could not be completed. You can try again below.' : '',
  );
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [waiting, setWaiting] = useState(confirming === '1');
  const inFlight = useRef(false);
  const lastPaid = useRef(false);
  const [pollVersion, setPollVersion] = useState(0);
  const query = useQuery({ queryKey: ['order', id], queryFn: () => fetchOrder(id), enabled: !!id });
  const refetch = query.refetch;
  const paymentStatus = query.data?.order.payment_status;
  const order = query.data?.order;
  const delivery = query.data?.delivery;
  const items = query.data?.items ?? [];
  const tracking = useDriverLocation(delivery?.id, delivery?.status === 'picked_up');
  const { height } = useWindowDimensions();
  useEffect(() => {
    if (!id) return;
    const refresh = () => {
      void refetch();
    };
    const channel = supabase
      .channel(`customer-order:${id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `id=eq.${id}` },
        refresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'deliveries', filter: `order_id=eq.${id}` },
        refresh,
      )
      .subscribe((status) => {
        setLive(status === 'SUBSCRIBED');
        if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')
          refresh();
      });
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      app.remove();
      void supabase.removeChannel(channel);
    };
    // Refetch is stable across renders.
  }, [id, refetch]);
  useEffect(() => {
    if (!paymentStatus || !['unpaid', 'refund_pending', 'void_pending'].includes(paymentStatus))
      return;
    const interval = setInterval(() => void refetch(), 3000);
    const timeout =
      paymentStatus === 'unpaid'
        ? setTimeout(() => {
            clearInterval(interval);
            setTimedOut(true);
          }, 60_000)
        : undefined;
    return () => {
      clearInterval(interval);
      if (timeout) clearTimeout(timeout);
    };
  }, [id, paymentStatus, refetch, pollVersion]);
  useEffect(() => {
    if (order?.payment_status === 'paid' && !lastPaid.current) {
      lastPaid.current = true;
      if (waiting) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    }
  }, [order?.payment_status, waiting]);
  async function completePayment() {
    if (!order || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const stored = await getOrderAttempt(order.id);
      const input = stored?.input ?? {
        items: items.map((item) => ({ product_id: item.product_id, quantity: item.quantity })),
        dropoff: { address: order.dropoff_address, lat: order.dropoff_lat, lng: order.dropoff_lng },
        ...(order.notes ? { notes: order.notes } : {}),
      };
      const key = stored?.key ?? order.idempotency_key;
      const payment = await createOrder(key, input);
      await saveOrderAttempt(order.id, key, input);
      const init = await stripe.initPaymentSheet({
        ...paymentSheetParams(payment.client_secret),
        primaryButtonLabel: `Pay ${money(payment.amount)}`,
      });
      if (init.error) throw new Error(init.error.message);
      const result = await stripe.presentPaymentSheet();
      if (!result.error) {
        useCart.getState().clear();
        setWaiting(true);
        setTimedOut(false);
        setPollVersion((value) => value + 1);
        void query.refetch();
      } else if (result.error.code !== 'Canceled') setError(result.error.message);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : 'Could not start payment. Please try again.',
      );
      void query.refetch();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  async function cancel() {
    if (!order || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await cancelOrder(order.id);
      setSheet(false);
      await query.refetch();
    } catch (error) {
      setSheet(false);
      setError(error instanceof Error ? error.message : 'Could not cancel this order.');
      void query.refetch();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  const cancellable =
    order &&
    (order.status === 'pending_payment' ||
      (order.status === 'confirmed' &&
        !!delivery &&
        ['unassigned', 'assigned'].includes(delivery.status)));
  const refundCopy =
    order?.payment_status === 'voided'
      ? 'Cancelled — no charge'
      : order?.payment_status === 'void_pending'
        ? 'Cancellation processing — no charge expected'
        : order?.payment_status === 'refund_pending'
          ? 'Refund processing'
          : order?.payment_status === 'refunded'
            ? `Refunded ${money(order.refunded_amount_cents || order.total_cents)} — appears in 5–10 business days`
            : order?.payment_status === 'refund_failed'
              ? 'Refund needs attention — we’re on it'
              : null;
  return (
    <Screen contentStyle={{ gap: 20 }}>
      {delivery && (
        <View style={styles.mapTop}>
          <TrackingMap
            pickup={{ latitude: delivery.pickup_lat, longitude: delivery.pickup_lng }}
            dropoff={{ latitude: delivery.dropoff_lat, longitude: delivery.dropoff_lng }}
            location={tracking.location}
            height={height * 0.55}
          />
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={() => router.back()}
        style={({ pressed }) => [
          styles.backButton,
          delivery && styles.backOverlay,
          pressed && styles.pressed,
        ]}
      >
        <ArrowLeft />
      </Pressable>
      <OfflineBanner />
      {query.isPending ? (
        <Loading />
      ) : query.isError || !order ? (
        <>
          <Text variant="heading">Couldn’t load your order</Text>
          <Button title="Try again" onPress={() => void query.refetch()} />
        </>
      ) : (
        <>
          <View style={styles.orderStatus}>
            <OrderStatus order={order} delivery={delivery} />
            <TrackingStatus
              location={delivery?.status === 'picked_up' ? tracking.location : null}
              live={delivery?.status === 'picked_up' ? tracking.live : live}
              dropoff={
                delivery
                  ? { latitude: delivery.dropoff_lat, longitude: delivery.dropoff_lng }
                  : null
              }
            />
          </View>
          {error ? <Banner message={error} /> : null}
          {waiting && order.payment_status === 'unpaid' && (
            <Card>
              <ActivityIndicator color={theme.colors.ink} />
              <Text variant="lead">Confirming payment with Stripe…</Text>
              <Text variant="small">
                {timedOut
                  ? 'Confirmation is taking longer than expected. We’ll update your order when payment is verified.'
                  : 'This may take a moment. Please don’t pay again.'}
              </Text>
            </Card>
          )}
          {refundCopy && <Banner message={refundCopy} />}
          {order.status === 'pending_payment' && order.payment_status === 'unpaid' && !waiting && (
            <Button
              title="Complete payment ·"
              amount={money(order.total_cents)}
              loading={busy}
              onPress={() => void completePayment()}
            />
          )}
          <OrderProgressCard order={order} delivery={delivery} />
          <OrderItemsCard items={items} />
          <ReceiptCard order={order} />
          {cancellable && (
            <Button
              title="Cancel order"
              variant="destructive"
              disabled={busy}
              onPress={() => setSheet(true)}
            />
          )}
          <Sheet open={sheet} onClose={() => setSheet(false)}>
            <Text variant="heading">Cancel this order?</Text>
            <Text>
              {order.payment_status === 'unpaid' ? (
                'Your payment will be cancelled and you will not be charged.'
              ) : (
                <>
                  Full refund of <Text variant="mono">{money(order.total_cents)}</Text> to your
                  card.
                </>
              )}
            </Text>
            <Button
              title="Yes, cancel order"
              variant="destructive"
              loading={busy}
              onPress={() => void cancel()}
            />
            <Button
              title="Keep order"
              variant="secondary"
              disabled={busy}
              onPress={() => setSheet(false)}
            />
          </Sheet>
        </>
      )}
    </Screen>
  );
}

function TrackingStatus({
  location,
  live,
  dropoff,
}: {
  location: DriverLocation | null;
  live: boolean;
  dropoff: { latitude: number; longitude: number } | null;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!location || !dropoff)
    return (
      <View style={styles.liveRow}>
        {live && <PulseDot color={theme.colors.green[500]} />}
        <Text variant="small" style={live ? styles.liveText : styles.muted}>
          {live ? 'Live' : 'Reconnecting…'}
        </Text>
      </View>
    );
  const seconds = Math.max(0, Math.floor((now - Date.parse(location.recorded_at)) / 1000));
  const age = seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min`;
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(dropoff.latitude - location.lat);
  const dLng = radians(dropoff.longitude - location.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(location.lat)) * Math.cos(radians(dropoff.latitude)) * Math.sin(dLng / 2) ** 2;
  const distance = 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  const minutes = Math.max(1, Math.ceil(distance / Math.max(location.speed_mps ?? 0, 6) / 60));
  return (
    <View style={styles.orderStatus}>
      <View style={styles.liveRow}>
        {live && <PulseDot color={theme.colors.green[500]} />}
        <Text variant="small" style={live ? styles.liveText : styles.muted}>
          {live ? 'Live' : 'Reconnecting…'} · updated {age} ago · {minutes} min approx.
        </Text>
      </View>
      {seconds > 60 && <Banner message={`Driver’s signal is weak — last seen ${age} ago`} />}
    </View>
  );
}

function OrderStatus({ order, delivery }: { order: Order; delivery: Delivery | null | undefined }) {
  const headline =
    order.status === 'cancelled'
      ? 'Order cancelled'
      : order.status === 'delivered' || delivery?.status === 'delivered'
        ? 'Delivered'
        : delivery?.status === 'picked_up'
          ? `${delivery.driver_first_name ?? 'Driver'} is on the way`
          : delivery?.status === 'assigned'
            ? delivery.driver_first_name
              ? `Driver assigned: ${delivery.driver_first_name}`
              : 'Driver assigned'
            : order.payment_status === 'paid'
              ? 'Finding a driver…'
              : 'Payment pending';
  return (
    <View style={styles.orderStatus}>
      <View style={styles.headlineRow}>
        <Text variant="heading">{headline}</Text>
        {headline === 'Finding a driver…' && <PulseDot color={theme.colors.amber} />}
      </View>
      <View style={styles.metaRow}>
        <Text variant="mono">{order.short_code}</Text>
        <Text style={styles.muted}>·</Text>
        <StatusPill
          status={order.status === 'cancelled' ? 'cancelled' : (delivery?.status ?? order.status)}
        />
      </View>
    </View>
  );
}

function OrderProgressCard({
  order,
  delivery,
}: {
  order: Order;
  delivery: Delivery | null | undefined;
}) {
  return (
    <Card>
      <Text variant="lead">Order progress</Text>
      <Timeline
        steps={[
          { label: 'Paid', date: order.paid_at },
          {
            label: delivery?.driver_first_name
              ? `Driver assigned: ${delivery.driver_first_name}`
              : 'Driver assigned',
            date: delivery?.assigned_at ?? null,
          },
          { label: 'Picked up', date: delivery?.picked_up_at ?? null },
          { label: 'Delivered', date: delivery?.delivered_at ?? order.delivered_at },
        ]}
      />
    </Card>
  );
}

function OrderItemsCard({ items }: { items: OrderItem[] }) {
  return (
    <Card>
      <Text variant="lead">Items</Text>
      {items.map((item) => (
        <View key={item.id} style={styles.itemRow}>
          <Text style={{ flex: 1 }}>
            {item.quantity} × {item.name_snapshot}
          </Text>
          <Text variant="mono">
            {money(item.line_total_cents ?? item.quantity * item.unit_price_cents)}
          </Text>
        </View>
      ))}
    </Card>
  );
}

function ReceiptCard({ order }: { order: Order }) {
  const lines = [
    ['Subtotal', order.subtotal_cents],
    ['Delivery', order.delivery_fee_cents],
    ['HST', order.tax_cents],
    ['Total', order.total_cents],
  ] as const;
  return (
    <Card>
      <Text variant="lead">Receipt</Text>
      {lines.map(([label, amount]) => (
        <View key={label} style={styles.receiptRow}>
          <Text>{label}</Text>
          <Text variant="mono">{money(amount)}</Text>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  backButton: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  mapTop: {
    marginHorizontal: -20,
    marginTop: -20,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    overflow: 'hidden',
  },
  backOverlay: {
    position: 'absolute',
    top: 16,
    left: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    width: 44,
    height: 44,
    alignItems: 'center',
    elevation: 3,
  },
  pressed: { opacity: 0.65 },
  liveText: { color: theme.colors.green[700] },
  muted: { color: theme.colors.muted },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  orderStatus: { gap: 8 },
  headlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  receiptRow: { flexDirection: 'row', justifyContent: 'space-between' },
});
