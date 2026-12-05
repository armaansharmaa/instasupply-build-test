import { router, type Href } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Switch, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../../src/features/auth/AuthContext';
import { deliveryItems, friendlyError, type Delivery } from '../../../src/features/driver/api';
import { useLiveDeliveries } from '../../../src/features/driver/DriverDeliveriesProvider';
import { BatteryChip } from '../../../src/features/driver/BatteryChip';
import { useDriverDeliveries } from '../../../src/features/driver/useDriverDeliveries';
import { useDriverState } from '../../../src/features/driver/useDriverState';
import {
  Banner,
  Button,
  Card,
  EmptyState,
  OfflineBanner,
  PulseDot,
  Skeleton,
  StatusPill,
  Text,
  theme,
} from '../../../src/ui';

export default function DeliveriesScreen() {
  const uid = useAuth().session?.user.id;
  const state = useDriverState(uid);
  const deliveries = useDriverDeliveries(uid);
  const { live, newIds } = useLiveDeliveries();
  const online = state.data?.is_online ?? false;
  const today = new Date().toDateString();
  const active = deliveries.data?.filter((item) => item.status !== 'delivered') ?? [];
  const completed =
    deliveries.data?.filter(
      (item) =>
        item.status === 'delivered' &&
        item.delivered_at &&
        new Date(item.delivered_at).toDateString() === today,
    ) ?? [];
  const refresh = () => {
    void Promise.all([state.refetch(), deliveries.refetch()]);
  };
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={deliveries.isRefetching || state.isRefetching}
            onRefresh={refresh}
          />
        }
      >
        <OfflineBanner />
        <View style={styles.header}>
          <Text variant="title">Deliveries</Text>
          <BatteryChip />
        </View>
        <Card style={online ? styles.online : undefined}>
          <View style={styles.row}>
            <View style={styles.flex}>
              <Text variant="heading">{online ? 'Online' : 'Offline'}</Text>
              <Text variant="small">
                {online ? 'Ready for new deliveries' : 'Go online to receive deliveries'}
              </Text>
            </View>
            <Switch
              accessibilityLabel="Online"
              accessibilityState={{
                checked: online,
                disabled: state.toggle.isPending || !state.data,
              }}
              value={online}
              disabled={state.toggle.isPending || !state.data}
              onValueChange={(value) => state.toggle.mutate(value)}
              trackColor={{ true: theme.colors.green[500], false: theme.colors.line }}
              thumbColor={theme.colors.white}
              ios_backgroundColor={theme.colors.line}
            />
          </View>
        </Card>
        {state.toggle.isError && <Banner message={friendlyError(state.toggle.error)} />}
        <View style={styles.row}>
          <Text variant="heading">Active</Text>
          <View style={styles.live}>
            {live && <PulseDot color={theme.colors.green[500]} />}
            <Text variant="small">{live ? 'Live' : 'Reconnecting…'}</Text>
          </View>
        </View>
        {deliveries.isLoading || state.isLoading ? (
          <Skeleton />
        ) : deliveries.isError || state.isError ? (
          <>
            <Banner message="Could not load deliveries. Check your connection and try again." />
            <Button title="Try again" onPress={refresh} />
          </>
        ) : active.length ? (
          active.map((item) => (
            <DeliveryCard key={item.id} delivery={item} isNew={newIds.has(item.id)} />
          ))
        ) : (
          <EmptyState
            title={
              online ? "You're online — new deliveries appear here instantly." : 'You’re offline'
            }
            message={online ? undefined : 'Go online to receive new deliveries.'}
          />
        )}
        <Text variant="heading">Completed today</Text>
        {completed.length ? (
          completed.map((item) => <DeliveryCard key={item.id} delivery={item} isNew={false} />)
        ) : (
          <Text style={styles.muted}>No deliveries completed today.</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
function DeliveryCard({ delivery, isNew }: { delivery: Delivery; isNew: boolean }) {
  const reduced = useReducedMotion();
  const count = deliveryItems(delivery.items_summary).reduce((sum, item) => sum + item.quantity, 0);
  return (
    <Animated.View entering={isNew && !reduced ? FadeInDown : undefined}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Delivery for ${delivery.customer_first_name}, ${delivery.dropoff_address}`}
        onPress={() => router.push(`/(driver)/delivery/${delivery.id}` as Href)}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <Card style={delivery.status === 'cancelled' ? styles.cancelled : undefined}>
          <View style={styles.row}>
            <Text variant="lead" style={styles.flex}>
              {delivery.customer_first_name}
            </Text>
            {isNew && (
              <Text variant="caption" style={styles.new}>
                NEW
              </Text>
            )}
            <StatusPill status={delivery.status} />
          </View>
          <Text>{delivery.dropoff_address}</Text>
          <Text variant="small" style={styles.muted}>
            {count} {count === 1 ? 'item' : 'items'} · {delivery.order_short_code}
          </Text>
          {delivery.status === 'cancelled' && (
            <Banner message="Customer cancelled — do not pick up" />
          )}
        </Card>
      </Pressable>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.surface },
  content: { padding: 20, gap: 16, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  live: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  online: {
    borderWidth: 1,
    borderColor: theme.colors.green[300],
    shadowColor: theme.colors.green[500],
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 3,
  },
  cancelled: { opacity: 0.65 },
  pressed: { opacity: 0.7 },
  muted: { color: theme.colors.muted },
  new: {
    color: theme.colors.green[700],
    backgroundColor: theme.colors.green[50],
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
});
