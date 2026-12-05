import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { theme } from './theme';

export function StatusPill({ status }: { status: string }) {
  const labels: Record<string, string> = {
    pending_payment: 'Payment pending',
    confirmed: 'Confirmed',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
    unpaid: 'Unpaid',
    paid: 'Paid',
    unassigned: 'Finding driver',
    assigned: 'Driver assigned',
    picked_up: 'Picked up',
    voided: 'No charge',
    void_pending: 'Cancellation processing',
    refund_pending: 'Refund processing',
    refunded: 'Refunded',
    refund_failed: 'Needs attention',
  };
  const green = ['confirmed', 'paid', 'delivered', 'assigned', 'picked_up', 'refunded'].includes(
    status,
  );
  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: green
            ? theme.colors.green[50]
            : status === 'refund_failed'
              ? '#FDE9E7'
              : '#FFF3D6',
        },
      ]}
    >
      <Text
        variant="small"
        style={{
          color: green
            ? theme.colors.green[700]
            : status === 'refund_failed'
              ? theme.colors.red
              : '#735000',
        }}
      >
        {labels[status] ?? status.replace(/_/g, ' ')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
});
