import { useEffect, useState } from 'react';
import { AppState, Pressable, RefreshControl, ScrollView, View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../../src/features/auth/AuthContext';
import { fetchOrders } from '../../../src/features/customer/api';
import { supabase } from '../../../src/lib/supabase';
import { money } from '../../../src/lib/money';
import { Button } from '../../../src/ui/Button';
import { Card, Chip, EmptyState, OfflineBanner, Skeleton, StatusPill } from '../../../src/ui';
import { Text } from '../../../src/ui/Text';
import { theme } from '../../../src/ui/theme';
export default function Orders() {
  const router = useRouter();
  const { session } = useAuth();
  const [tab, setTab] = useState<'Active' | 'Past'>('Active');
  const query = useQuery({
    queryKey: ['orders', session?.user.id],
    queryFn: fetchOrders,
    enabled: !!session,
  });
  const refetch = query.refetch;
  useEffect(() => {
    if (!session?.user.id) return;
    const channel = supabase
      .channel(`customer-orders:${session.user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `customer_id=eq.${session.user.id}`,
        },
        () => void refetch(),
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')
          void refetch();
      });
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    return () => {
      app.remove();
      void supabase.removeChannel(channel);
    };
  }, [session?.user.id, refetch]);
  const orders = (query.data ?? []).filter((order) =>
    tab === 'Active'
      ? !['cancelled', 'delivered'].includes(order.status)
      : ['cancelled', 'delivered'].includes(order.status),
  );
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
        }
        contentContainerStyle={styles.screenContent}
      >
        <OfflineBanner />
        <Text variant="title">Orders</Text>
        <View style={styles.filters}>
          <Chip title="Active" selected={tab === 'Active'} onPress={() => setTab('Active')} />
          <Chip title="Past" selected={tab === 'Past'} onPress={() => setTab('Past')} />
        </View>
        {query.isPending ? (
          <Skeleton />
        ) : query.isError ? (
          <>
            <EmptyState
              title="Couldn’t load orders"
              message="Check your connection and try again."
            />
            <Button title="Try again" onPress={() => void query.refetch()} />
          </>
        ) : !orders.length ? (
          <EmptyState
            title={`No ${tab.toLowerCase()} orders`}
            message={
              tab === 'Active'
                ? 'Your current orders will appear here.'
                : 'Your completed and cancelled orders will appear here.'
            }
          />
        ) : (
          orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              onPress={() =>
                router.push({ pathname: '/(customer)/order/[id]', params: { id: order.id } })
              }
            />
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function OrderCard({
  order,
  onPress,
}: {
  order: Awaited<ReturnType<typeof fetchOrders>>[number];
  onPress: () => void;
}) {
  const itemCount = order.order_items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Order ${order.short_code}`}
      onPress={onPress}
    >
      <Card>
        <View style={styles.orderHeader}>
          <Text variant="mono">{order.short_code}</Text>
          <StatusPill status={order.status === 'cancelled' ? order.payment_status : order.status} />
        </View>
        <View style={styles.orderSummary}>
          <Text style={{ color: theme.colors.muted }}>{itemCount} items</Text>
          <Text variant="mono">{money(order.total_cents)}</Text>
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  screenContent: { padding: 20, gap: 20 },
  filters: { flexDirection: 'row', gap: 8 },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  orderSummary: { flexDirection: 'row', justifyContent: 'space-between' },
});
