import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { theme } from './theme';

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

export function StatusPill({ status }: { status: string }) {
  const green = ['confirmed', 'paid', 'assigned', 'picked_up', 'refunded'].includes(status);
  const red = ['cancelled', 'refund_failed'].includes(status);
  const amber = [
    'pending_payment',
    'unpaid',
    'unassigned',
    'void_pending',
    'refund_pending',
  ].includes(status);
  const backgroundColor = green
    ? theme.colors.green[50]
    : red
      ? '#FDE9E7'
      : amber
        ? '#FFF3D6'
        : theme.colors.chip;
  const color = green
    ? theme.colors.green[700]
    : red
      ? theme.colors.red
      : amber
        ? '#735000'
        : theme.colors.ink;
  return (
    <View style={[styles.pill, { backgroundColor }]}>
      <Text variant="small" style={{ color }}>
        {labels[status] ?? status.replace(/_/g, ' ')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    borderRadius: theme.radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
});
