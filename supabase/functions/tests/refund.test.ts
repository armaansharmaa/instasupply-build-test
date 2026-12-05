import { assertEquals, assertThrows } from '@std/assert';
import { nextRefundAttempt, refundRequest } from '../_shared/payments/refund.ts';

Deno.test('shared builder produces byte-identical parameters and keys across callers', () => {
  const order = { id: 'order-123', pi: 'pi-123', attempt: 0 };
  const cancel = refundRequest(order);
  const webhook = refundRequest({ ...order });
  const reconcile = refundRequest({ ...order });
  assertEquals(cancel, {
    params: {
      payment_intent: 'pi-123',
      reason: 'requested_by_customer',
      metadata: { order_id: 'order-123' },
    },
    options: { idempotencyKey: 'refund_order-123_0' }, // gitleaks:allow -- deterministic idempotency-key fixture
  });
  assertEquals(JSON.stringify(cancel), JSON.stringify(webhook));
  assertEquals(JSON.stringify(cancel), JSON.stringify(reconcile));
  assertEquals(
    refundRequest({ ...order, attempt: 1 }).options.idempotencyKey,
    'refund_order-123_1',
  );
});

Deno.test('refund attempts increment only after confirmed failure, with three total attempts', () => {
  for (const attempt of [0, 1, 2]) assertEquals(nextRefundAttempt(attempt, false), attempt);
  assertEquals(nextRefundAttempt(0, true), 1);
  assertEquals(nextRefundAttempt(1, true), 2);
  assertEquals(nextRefundAttempt(2, true), 'give_up');
});

Deno.test('invalid attempt indices are rejected', () => {
  for (const attempt of [-1, 1.5, 3, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assertThrows(() => nextRefundAttempt(attempt, true), RangeError);
  }
});
