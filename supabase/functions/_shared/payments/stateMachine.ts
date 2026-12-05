export type OrderStatus = 'pending_payment' | 'confirmed' | 'delivered' | 'cancelled';
export type PaymentStatus =
  | 'unpaid'
  | 'paid'
  | 'void_pending'
  | 'voided'
  | 'refund_pending'
  | 'refunded'
  | 'refund_failed';
export type DeliveryStatus = 'unassigned' | 'assigned' | 'picked_up' | 'delivered' | 'cancelled';

type PaymentOrder = { status: OrderStatus; paymentStatus: PaymentStatus };
type CancellationOrder = PaymentOrder & { hasPaymentIntent: boolean };

export function cancellationAction(
  order: CancellationOrder,
  delivery?: { status: DeliveryStatus },
): 'void_pi' | 'refund' | 'none' | 'not_cancellable' {
  if (delivery?.status === 'picked_up' || delivery?.status === 'delivered') {
    return 'not_cancellable';
  }
  if (order.status === 'cancelled') {
    if (order.paymentStatus === 'void_pending') return 'void_pi';
    if (order.paymentStatus === 'refund_pending') return 'refund';
    return 'none';
  }
  if (order.status === 'delivered') return 'not_cancellable';
  if (order.paymentStatus === 'unpaid') return order.hasPaymentIntent ? 'void_pi' : 'none';
  if (order.paymentStatus === 'paid') return 'refund';
  return 'none';
}

export function onPaymentSucceeded(
  order: PaymentOrder,
): 'confirm' | 'already_paid' | 'already_refunding' | 'refund_required' {
  if (order.paymentStatus === 'paid') return 'already_paid';
  if (
    order.paymentStatus === 'refund_pending' || order.paymentStatus === 'refunded' ||
    order.paymentStatus === 'refund_failed'
  ) return 'already_refunding';
  if (
    order.status === 'cancelled' &&
    (order.paymentStatus === 'void_pending' || order.paymentStatus === 'voided')
  ) return 'refund_required';
  return 'confirm';
}

export function onRefundStatus(
  current: PaymentStatus,
  refundStatus: 'pending' | 'succeeded' | 'failed' | 'canceled',
): PaymentStatus {
  if (current !== 'refund_pending' && current !== 'refund_failed') return current;
  if (refundStatus === 'succeeded') return 'refunded';
  if (refundStatus === 'failed' || refundStatus === 'canceled') return 'refund_failed';
  return current;
}

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return (from === 'pending_payment' && (to === 'confirmed' || to === 'cancelled')) ||
    (from === 'confirmed' && (to === 'delivered' || to === 'cancelled'));
}

export function canAdvanceDelivery(from: DeliveryStatus, to: DeliveryStatus): boolean {
  return (from === 'assigned' && to === 'picked_up') ||
    (from === 'picked_up' && to === 'delivered');
}

const PAYMENT_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  unpaid: ['paid', 'void_pending', 'voided'],
  paid: ['refund_pending'],
  void_pending: ['voided', 'refund_pending'],
  // A late payment_intent.succeeded means Stripe captured money we thought was voided, so it must be refunded.
  voided: ['refund_pending'],
  refund_pending: ['refunded', 'refund_failed'],
  refunded: [],
  refund_failed: ['refund_pending', 'refunded'],
};

export function canTransitionPayment(from: PaymentStatus, to: PaymentStatus): boolean {
  return PAYMENT_TRANSITIONS[from].includes(to);
}
