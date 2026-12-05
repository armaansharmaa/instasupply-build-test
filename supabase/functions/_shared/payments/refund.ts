export const refundRequest = (o: { id: string; pi: string; attempt: number }) => ({
  params: {
    payment_intent: o.pi,
    reason: 'requested_by_customer' as const,
    metadata: { order_id: o.id },
  },
  options: { idempotencyKey: `refund_${o.id}_${o.attempt}` },
});

export function nextRefundAttempt(
  current: number,
  previousRefundConfirmedFailed: boolean,
): number | 'give_up' {
  if (!Number.isSafeInteger(current) || current < 0 || current >= 3) {
    throw new RangeError('Refund attempt must be an integer from 0 to 2');
  }
  if (!previousRefundConfirmedFailed) return current;
  return current === 2 ? 'give_up' : current + 1;
}
