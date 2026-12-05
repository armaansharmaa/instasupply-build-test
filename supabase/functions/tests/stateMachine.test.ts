import { assertEquals } from '@std/assert';
import {
  canAdvanceDelivery,
  cancellationAction,
  canTransitionOrder,
  canTransitionPayment,
  type DeliveryStatus,
  onPaymentSucceeded,
  onRefundStatus,
  type OrderStatus,
  type PaymentStatus,
} from '../_shared/payments/stateMachine.ts';

const paymentStatuses: PaymentStatus[] = [
  'unpaid',
  'paid',
  'void_pending',
  'voided',
  'refund_pending',
  'refunded',
  'refund_failed',
];
const deliveryStatuses: DeliveryStatus[] = [
  'unassigned',
  'assigned',
  'picked_up',
  'delivered',
  'cancelled',
];
const orderStatuses: OrderStatus[] = ['pending_payment', 'confirmed', 'delivered', 'cancelled'];

Deno.test('only documented payment transitions are allowed, with terminal states monotonic', () => {
  const allowed = new Set([
    'unpaid:paid',
    'unpaid:void_pending',
    'unpaid:voided',
    'paid:refund_pending',
    'void_pending:voided',
    'void_pending:refund_pending',
    'voided:refund_pending',
    'refund_pending:refunded',
    'refund_pending:refund_failed',
    'refund_failed:refund_pending',
    'refund_failed:refunded',
  ]);
  for (const from of paymentStatuses) {
    for (const to of paymentStatuses) {
      assertEquals(
        canTransitionPayment(from, to),
        allowed.has(`${from}:${to}`),
        `${from} -> ${to}`,
      );
    }
  }
  // payment_intent.payment_failed is recorded without any payment-status transition.
  assertEquals(canTransitionPayment('paid', 'unpaid'), false);
  // Every outcome onPaymentSucceeded can demand must be a legal transition.
  for (const paymentStatus of ['void_pending', 'voided'] as const) {
    assertEquals(onPaymentSucceeded({ status: 'cancelled', paymentStatus }), 'refund_required');
    assertEquals(canTransitionPayment(paymentStatus, 'refund_pending'), true);
  }
  // refunded is the only payment state nothing leaves.
  for (const to of paymentStatuses) assertEquals(canTransitionPayment('refunded', to), false);
});

Deno.test('driver can only advance assigned to picked up and picked up to delivered', () => {
  for (const from of deliveryStatuses) {
    for (const to of deliveryStatuses) {
      const allowed = (from === 'assigned' && to === 'picked_up') ||
        (from === 'picked_up' && to === 'delivered');
      assertEquals(canAdvanceDelivery(from, to), allowed, `${from} -> ${to}`);
    }
  }
});

Deno.test('cancellation handles unpaid and paid orders with and without deliveries', () => {
  for (
    const delivery of [undefined, { status: 'unassigned' as const }, {
      status: 'assigned' as const,
    }]
  ) {
    assertEquals(
      cancellationAction({
        status: 'pending_payment',
        paymentStatus: 'unpaid',
        hasPaymentIntent: true,
      }, delivery),
      'void_pi',
    );
    assertEquals(
      cancellationAction({
        status: 'pending_payment',
        paymentStatus: 'unpaid',
        hasPaymentIntent: false,
      }, delivery),
      'none',
    );
    assertEquals(
      cancellationAction(
        { status: 'confirmed', paymentStatus: 'paid', hasPaymentIntent: true },
        delivery,
      ),
      'refund',
    );
  }
});

Deno.test('pickup and delivery prohibit cancellation even if payment work is pending', () => {
  for (const status of orderStatuses) {
    for (const paymentStatus of paymentStatuses) {
      for (const deliveryStatus of ['picked_up', 'delivered'] as const) {
        assertEquals(
          cancellationAction({ status, paymentStatus, hasPaymentIntent: true }, {
            status: deliveryStatus,
          }),
          'not_cancellable',
        );
      }
    }
  }
  assertEquals(
    cancellationAction({ status: 'delivered', paymentStatus: 'paid', hasPaymentIntent: true }),
    'not_cancellable',
  );
});

Deno.test('already cancelled orders redrive pending work and leave all other states alone', () => {
  for (const paymentStatus of paymentStatuses) {
    const expected = paymentStatus === 'void_pending'
      ? 'void_pi'
      : paymentStatus === 'refund_pending'
      ? 'refund'
      : 'none';
    assertEquals(
      cancellationAction({ status: 'cancelled', paymentStatus, hasPaymentIntent: true }),
      expected,
    );
  }
});

Deno.test('payment success follows the confirmation decision table in order', () => {
  for (const status of orderStatuses) {
    assertEquals(onPaymentSucceeded({ status, paymentStatus: 'paid' }), 'already_paid');
    for (const paymentStatus of ['refund_pending', 'refunded', 'refund_failed'] as const) {
      assertEquals(onPaymentSucceeded({ status, paymentStatus }), 'already_refunding');
    }
  }
  for (const paymentStatus of ['void_pending', 'voided'] as const) {
    assertEquals(onPaymentSucceeded({ status: 'cancelled', paymentStatus }), 'refund_required');
  }
  assertEquals(
    onPaymentSucceeded({ status: 'pending_payment', paymentStatus: 'unpaid' }),
    'confirm',
  );
});

Deno.test('refund statuses do not regress refunded or unrelated payment states', () => {
  for (const status of ['pending', 'succeeded', 'failed', 'canceled'] as const) {
    for (const current of ['unpaid', 'paid', 'void_pending', 'voided', 'refunded'] as const) {
      assertEquals(onRefundStatus(current, status), current);
    }
  }
  assertEquals(onRefundStatus('refund_pending', 'pending'), 'refund_pending');
  assertEquals(onRefundStatus('refund_pending', 'succeeded'), 'refunded');
  assertEquals(onRefundStatus('refund_pending', 'failed'), 'refund_failed');
  assertEquals(onRefundStatus('refund_pending', 'canceled'), 'refund_failed');
  assertEquals(onRefundStatus('refund_failed', 'pending'), 'refund_failed');
  assertEquals(onRefundStatus('refund_failed', 'failed'), 'refund_failed');
  assertEquals(onRefundStatus('refund_failed', 'canceled'), 'refund_failed');
  assertEquals(onRefundStatus('refund_failed', 'succeeded'), 'refunded');
});

Deno.test('late payment success after cancellation and successful refund cannot trigger another refund', () => {
  const action = cancellationAction({
    status: 'confirmed',
    paymentStatus: 'paid',
    hasPaymentIntent: true,
  });
  assertEquals(action, 'refund');
  const paymentStatus = onRefundStatus('refund_pending', 'succeeded');
  assertEquals(paymentStatus, 'refunded');
  assertEquals(onPaymentSucceeded({ status: 'cancelled', paymentStatus }), 'already_refunding');
});

Deno.test('all payment success cases respect decision table precedence', () => {
  for (const status of orderStatuses) {
    for (const paymentStatus of paymentStatuses) {
      let expected: ReturnType<typeof onPaymentSucceeded> = 'confirm';
      if (paymentStatus === 'paid') expected = 'already_paid';
      else if (['refund_pending', 'refunded', 'refund_failed'].includes(paymentStatus)) {
        expected = 'already_refunding';
      } else if (status === 'cancelled' && ['void_pending', 'voided'].includes(paymentStatus)) {
        expected = 'refund_required';
      }
      assertEquals(
        onPaymentSucceeded({ status, paymentStatus }),
        expected,
        `${status}/${paymentStatus}`,
      );
    }
  }
});

Deno.test('only documented order transitions are allowed', () => {
  const allowed = new Set([
    'pending_payment:confirmed',
    'pending_payment:cancelled',
    'confirmed:delivered',
    'confirmed:cancelled',
  ]);
  for (const from of orderStatuses) {
    for (const to of orderStatuses) {
      assertEquals(canTransitionOrder(from, to), allowed.has(`${from}:${to}`), `${from} -> ${to}`);
    }
  }
});
