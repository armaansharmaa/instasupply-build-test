import { z } from 'zod';
import { requireVerifiedRole, type VerifiedRoleDeps } from '../auth.ts';
import { corsHeaders } from '../cors.ts';
import { HttpError, json } from '../errors.ts';
import { refundRequest } from './refund.ts';
import { DELIVERY_FEE_CENTS, TAX_RATE_BP } from './pricing.ts';

export type Order = {
  id: string;
  customer_id: string;
  short_code: string;
  status: string;
  payment_status: string;
  total_cents: number;
  currency: string;
  stripe_payment_intent_id: string | null;
  stripe_refund_id: string | null;
  refund_attempt: number;
};
export type Intent = {
  id: string;
  status: string;
  amount: number;
  amount_received: number;
  currency: string;
  client_secret: string | null;
  metadata: Record<string, string>;
};
export type Refund = {
  id: string;
  status: string | null;
  amount: number;
  payment_intent: string | { id: string } | null;
};
export type PaymentDeps = {
  auth: VerifiedRoleDeps;
  rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  getOrder: (id: string) => Promise<Order | null>;
  stripe: {
    createIntent: (
      params: {
        amount: number;
        currency: 'cad';
        payment_method_types: ['card'];
        metadata: { order_id: string; customer_id: string };
        description: string;
      },
      key: string,
    ) => Promise<Intent>;
    retrieveIntent: (id: string) => Promise<Intent>;
    cancelIntent: (id: string) => Promise<Intent>;
    createRefund: (request: ReturnType<typeof refundRequest>) => Promise<Refund>;
    retrieveRefund: (id: string) => Promise<Refund>;
    findIntents: (orderId: string) => Promise<Intent[]>;
  };
  now: () => number;
};
const uuid = z.uuid();
const inputSchema = z.object({
  items: z.array(z.object({ product_id: uuid, quantity: z.number() }).strict()),
  dropoff: z.object({
    address: z.string().min(5).max(200),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }).strict(),
  notes: z.string().max(280).optional(),
}).strict();
const cancelSchema = z.object({ order_id: uuid }).strict();
const idemSchema = z.uuidv4();
const pricingCodes = new Set([
  'empty_cart',
  'unknown_product',
  'inactive_product',
  'invalid_quantity',
  'duplicate_product',
  'too_many_lines',
  'total_too_high',
  'total_too_low',
]);

async function readBody(req: Request, limit: number): Promise<string> {
  if (!req.body || Number(req.headers.get('content-length')) > limit) {
    throw new HttpError(400, 'invalid_body');
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > limit) {
      await reader.cancel();
      throw new HttpError(400, 'invalid_body');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new HttpError(400, 'invalid_body');
  }
}
async function body(req: Request): Promise<unknown> {
  const text = await readBody(req, 8192);
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_body');
  }
}
function responseError(error: unknown): Response {
  let e = error instanceof HttpError ? error : new HttpError(502, 'payment_provider_error');
  if (!(error instanceof HttpError) && error instanceof Error) {
    if (pricingCodes.has(error.message)) e = new HttpError(422, error.message);
    if (error.message === 'too_many_pending') e = new HttpError(429, error.message);
    if (error.message === 'not_found') e = new HttpError(404, error.message);
    if (error.message === 'not_cancellable' || error.message === 'order_not_payable') {
      e = new HttpError(409, error.message);
    }
  }
  return json({ error: { code: e.code, message: e.message } }, e.status);
}
function start(req: Request): Response | null {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== 'POST') {
    return json({ error: { code: 'invalid_body', message: 'invalid_body' } }, 405);
  }
  return null;
}
const payable = (o: Order) => o.status === 'pending_payment' && o.payment_status === 'unpaid';
const payableIntent = (pi: Intent) =>
  ['requires_payment_method', 'requires_confirmation', 'requires_action'].includes(pi.status);

export function createOrderHandler(deps: PaymentDeps) {
  return async (req: Request): Promise<Response> => {
    const early = start(req);
    if (early) return early;
    try {
      const user = await requireVerifiedRole(req, 'customer', deps.auth);
      const parsed = inputSchema.safeParse(await body(req));
      const idem = idemSchema.safeParse(req.headers.get('idempotency-key'));
      if (!parsed.success || !idem.success) throw new HttpError(400, 'invalid_body');
      const { items, dropoff, notes } = parsed.data;
      const o = await deps.rpc('srv_create_pending_order', {
        p_customer: user.userId,
        p_idem: idem.data,
        p_items: items,
        p_address: dropoff.address,
        p_lat: dropoff.lat,
        p_lng: dropoff.lng,
        p_notes: notes ?? null,
        p_fee: DELIVERY_FEE_CENTS,
        p_tax_rate_bp: TAX_RATE_BP,
      }) as Order;
      if (!payable(o)) throw new HttpError(409, 'order_not_payable');
      let pi: Intent;
      if (o.stripe_payment_intent_id) {
        pi = await deps.stripe.retrieveIntent(o.stripe_payment_intent_id);
      } else {
        pi = await deps.stripe.createIntent({
          amount: o.total_cents,
          currency: 'cad',
          payment_method_types: ['card'],
          metadata: { order_id: o.id, customer_id: o.customer_id },
          description: `InstaSupply order ${o.short_code}`,
        }, `pi_create_${o.id}`);
        try {
          await deps.rpc('srv_attach_payment_intent', { p_order: o.id, p_pi: pi.id });
        } catch (error) {
          if (error instanceof Error && error.message === 'order_not_payable') {
            try {
              await deps.stripe.cancelIntent(pi.id);
            } catch { /* Reconcile finds orphaned intents. */ }
            throw new HttpError(409, 'order_not_payable');
          }
          throw error;
        }
      }
      const current = await deps.getOrder(o.id);
      if (
        !current || !payable(current) || current.stripe_payment_intent_id !== pi.id ||
        !payableIntent(pi) || !pi.client_secret
      ) throw new HttpError(409, 'order_not_payable');
      return json({
        order_id: o.id,
        short_code: o.short_code,
        client_secret: pi.client_secret,
        amount: o.total_cents,
        currency: 'cad',
      });
    } catch (error) {
      return responseError(error);
    }
  };
}
async function confirm(deps: PaymentDeps, pi: Intent, event: string): Promise<string> {
  const meta = uuid.safeParse(pi.metadata.order_id);
  return await deps.rpc('srv_confirm_payment', {
    p_pi: pi.id,
    p_amount: pi.amount_received,
    p_currency: pi.currency,
    p_order_id_meta: meta.success ? meta.data : null,
    p_event: event,
  }) as string;
}
async function makeRefund(deps: PaymentDeps, o: Order) {
  if (!o.stripe_payment_intent_id) throw new Error('missing_pi');
  const refund = await deps.stripe.createRefund(
    refundRequest({ id: o.id, pi: o.stripe_payment_intent_id, attempt: o.refund_attempt }),
  );
  await deps.rpc('srv_set_refund_id', {
    p_order: o.id,
    p_refund_id: refund.id,
    p_attempt: o.refund_attempt,
  });
  return refund;
}
function isMissingIntent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error &&
    error.code === 'resource_missing';
}
async function drive(deps: PaymentDeps, action: string, o: Order): Promise<void> {
  if (action === 'refund') {
    await makeRefund(deps, o);
    return;
  }
  if (action !== 'void_pi' || !o.stripe_payment_intent_id) return;
  let pi: Intent;
  try {
    pi = await deps.stripe.cancelIntent(o.stripe_payment_intent_id);
  } catch (error) {
    if (isMissingIntent(error)) {
      await deps.rpc('srv_mark_voided', { p_pi: o.stripe_payment_intent_id });
      return;
    }
    try {
      pi = await deps.stripe.retrieveIntent(o.stripe_payment_intent_id);
    } catch (retrieveError) {
      if (!isMissingIntent(retrieveError)) throw retrieveError;
      await deps.rpc('srv_mark_voided', { p_pi: o.stripe_payment_intent_id });
      return;
    }
  }
  if (pi.status === 'canceled') await deps.rpc('srv_mark_voided', { p_pi: pi.id });
  else if (pi.status === 'succeeded') {
    const result = await confirm(deps, pi, 'cancel-race');
    if (result === 'refund_required' || result === 'already_refunding') {
      const current = await deps.getOrder(o.id);
      if (current?.payment_status === 'refund_pending') await makeRefund(deps, current);
    }
  } else throw new Error('stripe_processing');
}
function publicOrder(o: Order) {
  return { id: o.id, status: o.status, payment_status: o.payment_status };
}
export function cancelOrderHandler(deps: PaymentDeps) {
  return async (req: Request): Promise<Response> => {
    const early = start(req);
    if (early) return early;
    try {
      const user = await requireVerifiedRole(req, 'customer', deps.auth);
      const parsed = cancelSchema.safeParse(await body(req));
      if (!parsed.success) throw new HttpError(400, 'invalid_body');
      const result = await deps.rpc('srv_request_cancel', {
        p_order: parsed.data.order_id,
        p_actor: user.userId,
        p_reason: 'customer',
      }) as { action: string; order: Order };
      let pending = false;
      try {
        await drive(deps, result.action, result.order);
      } catch {
        pending = true;
      }
      const current = await deps.getOrder(result.order.id) ?? result.order;
      return json({ order: publicOrder(current), action: result.action }, pending ? 202 : 200);
    } catch (error) {
      return responseError(error);
    }
  };
}

export type Event = {
  id: string;
  type: string;
  livemode: boolean;
  data: { object: Record<string, unknown> };
};
type WebhookDeps = PaymentDeps & {
  verifyEvent: (body: string, signature: string) => Promise<Event>;
};
function idOf(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && typeof (value as { id?: unknown }).id === 'string') {
    return (value as { id: string }).id;
  }
  return null;
}
export function webhookHandler(deps: WebhookDeps) {
  return async (req: Request): Promise<Response> => {
    const early = start(req);
    if (early) return early;
    let event: Event;
    try {
      event = await deps.verifyEvent(
        await readBody(req, 262144),
        req.headers.get('stripe-signature') ?? '',
      );
    } catch {
      return json({ error: { code: 'invalid_signature', message: 'invalid_signature' } }, 400);
    }
    if (event.livemode !== false) {
      return json({ error: { code: 'invalid_event', message: 'invalid_event' } }, 400);
    }
    const obj = event.data.object;
    const piId = event.type.startsWith('payment_intent.') ? idOf(obj) : idOf(obj.payment_intent);
    try {
      if (
        await deps.rpc('srv_begin_stripe_event', { p_id: event.id, p_type: event.type, p_pi: piId })
      ) return json({ received: true });
      switch (event.type) {
        case 'payment_intent.succeeded': {
          const pi = obj as unknown as Intent;
          const result = await confirm(deps, pi, event.id);
          if (result === 'refund_required') {
            const orderId = pi.metadata?.order_id;
            const order = orderId ? await deps.getOrder(orderId) : null;
            if (!order) throw new Error('missing_order');
            await makeRefund(deps, order);
          }
          break;
        }
        case 'payment_intent.payment_failed':
          if (piId) {
            await deps.rpc('srv_record_payment_error', {
              p_pi: piId,
              p_error: (obj.last_payment_error as { code?: string } | null)?.code ??
                'payment_failed',
            });
          }
          break;
        case 'payment_intent.canceled':
          if (piId) await deps.rpc('srv_mark_voided', { p_pi: piId });
          break;
        case 'refund.created':
        case 'refund.updated':
        case 'refund.failed':
          if (piId) {
            await deps.rpc('srv_mark_refund', {
              p_pi: piId,
              p_refund_id: idOf(obj),
              p_status: event.type === 'refund.failed' ? 'failed' : obj.status,
              p_amount: obj.amount,
            });
          }
          break;
        case 'charge.refunded':
          if (piId) {
            await deps.rpc('srv_mark_refund', {
              p_pi: piId,
              p_refund_id: null,
              p_status: 'succeeded',
              p_amount: obj.amount_refunded,
            });
          }
          break;
        case 'charge.dispute.created':
          if (piId) {
            await deps.rpc('srv_record_payment_error', {
              p_pi: piId,
              p_error: 'charge_dispute_created',
            });
          }
          break;
      }
      await deps.rpc('srv_finish_stripe_event', { p_id: event.id, p_error: null });
      return json({ received: true });
    } catch {
      try {
        await deps.rpc('srv_finish_stripe_event', { p_id: event.id, p_error: 'processing_error' });
      } catch { /* Stripe retries. */ }
      return json({ error: { code: 'processing_error', message: 'processing_error' } }, 500);
    }
  };
}
function constantTimeEqual(a: string, b: string): boolean {
  const aa = new TextEncoder().encode(a);
  const bb = new TextEncoder().encode(b);
  let diff = aa.length ^ bb.length;
  for (let i = 0; i < Math.max(aa.length, bb.length); i++) diff |= (aa[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0 && bb.length > 0;
}
export function reconcileHandler(deps: PaymentDeps, secret: string) {
  return async (req: Request): Promise<Response> => {
    const early = start(req);
    if (early) return early;
    if (!constantTimeEqual(req.headers.get('x-internal-secret') ?? '', secret)) {
      return json({ error: { code: 'unauthorized', message: 'unauthorized' } }, 401);
    }
    let processed = 0, failed = 0;
    try {
      const orders = await deps.rpc('srv_reconcile_candidates', {}) as Order[];
      for (let o of orders) {
        try {
          if (o.status === 'pending_payment') {
            let pi: Intent | null = null;
            if (o.stripe_payment_intent_id) {
              try {
                pi = await deps.stripe.retrieveIntent(o.stripe_payment_intent_id);
              } catch (error) {
                if (!isMissingIntent(error)) throw error;
              }
            }
            if (pi?.status === 'succeeded') await confirm(deps, pi, 'reconcile');
            else {
              const result = await deps.rpc('srv_request_cancel', {
                p_order: o.id,
                p_actor: null,
                p_reason: 'expired',
              }) as { action: string; order: Order };
              await drive(deps, result.action, result.order);
            }
          } else if (o.payment_status === 'void_pending') await drive(deps, 'void_pi', o);
          else if (o.payment_status === 'refund_failed' && o.refund_attempt < 2) {
            o = await deps.rpc('srv_bump_refund_attempt', { p_order: o.id }) as Order;
            if (o.payment_status === 'refund_pending') await makeRefund(deps, o);
          } else if (o.payment_status === 'refund_pending') {
            if (!o.stripe_refund_id) await makeRefund(deps, o);
            else {
              const r = await deps.stripe.retrieveRefund(o.stripe_refund_id);
              await deps.rpc('srv_mark_refund', {
                p_pi: o.stripe_payment_intent_id,
                p_refund_id: r.id,
                p_status: r.status,
                p_amount: r.amount,
              });
            }
          } else if (o.status === 'confirmed') {
            await deps.rpc('srv_assign_delivery', { p_order: o.id });
          }
          if (o.status === 'cancelled' && !o.stripe_payment_intent_id) {
            for (const pi of await deps.stripe.findIntents(o.id)) {
              if (payableIntent(pi)) await deps.stripe.cancelIntent(pi.id);
              else if (pi.status === 'succeeded') {
                const claimed = await deps.rpc('srv_claim_orphan_pi', {
                  p_order: o.id,
                  p_pi: pi.id,
                  p_amount: pi.amount,
                  p_currency: pi.currency,
                  p_customer: pi.metadata.customer_id,
                });
                if (claimed && await confirm(deps, pi, 'reconcile-orphan') === 'refund_required') {
                  const current = await deps.getOrder(o.id);
                  if (current) await makeRefund(deps, current);
                }
              }
            }
            await deps.rpc('srv_mark_orphan_swept', { p_order: o.id });
          }
          processed++;
        } catch {
          failed++;
        }
      }
      return json({ processed, failed });
    } catch {
      return json({ error: { code: 'processing_error', message: 'processing_error' } }, 500);
    }
  };
}
