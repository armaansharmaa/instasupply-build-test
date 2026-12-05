import { assert, assertEquals } from '@std/assert';
import Stripe from 'npm:stripe@18';
import {
  cancelOrderHandler,
  createOrderHandler,
  type Event,
  type Intent,
  type Order,
  type PaymentDeps,
  reconcileHandler,
  webhookHandler,
} from '../_shared/payments/handlers.ts';

const oid = '11111111-1111-4111-8111-111111111111';
const uid = '22222222-2222-4222-8222-222222222222';
const idem = '33333333-3333-4333-8333-333333333333';
const sid = '44444444-4444-4444-8444-444444444444';
const jwt = `x.${
  btoa(JSON.stringify({ sub: uid, session_id: sid, amr: [{ method: 'password' }] }))
}.x`;
const input = {
  items: [{ product_id: '55555555-5555-4555-8555-555555555555', quantity: 1 }],
  dropoff: { address: '123 Test Road', lat: 43.6, lng: -79.4 },
};
const secret = 'whsec_unit_test';
const stripe = new Stripe('sk_test_fake', { httpClient: Stripe.createFetchHttpClient() });
function req(data: unknown, extra: Record<string, string> = {}) {
  return new Request('http://localhost', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${jwt}`,
      'idempotency-key': idem,
      'content-type': 'application/json',
      ...extra,
    },
    body: JSON.stringify(data),
  });
}
function fake() {
  const o: Order = {
    id: oid,
    customer_id: uid,
    short_code: 'IS-ABCD',
    status: 'pending_payment',
    payment_status: 'unpaid',
    total_cents: 1500,
    currency: 'cad',
    stripe_payment_intent_id: null,
    stripe_refund_id: null,
    refund_attempt: 0,
  };
  const pi: Intent = {
    id: 'pi_test',
    amount: 1500,
    amount_received: 1500,
    currency: 'cad',
    status: 'requires_payment_method',
    client_secret: 'secret',
    metadata: { order_id: oid, customer_id: uid },
  };
  let refunds = 0, voids = 0, confirms = 0, failVoid = false;
  const processed = new Set<string>();
  const deps: PaymentDeps & { verifyEvent: (body: string, sig: string) => Promise<Event> } = {
    now: Date.now,
    auth: {
      getUser: () => Promise.resolve({ id: uid }),
      sessionStatus: () => Promise.resolve({ verified: true, role: 'customer' }),
    },
    getOrder: () => Promise.resolve({ ...o }),
    async rpc(name, args) {
      await Promise.resolve();
      switch (name) {
        case 'srv_create_pending_order':
          return { ...o };
        case 'srv_attach_payment_intent':
          if (o.status === 'cancelled') throw new Error('order_not_payable');
          o.stripe_payment_intent_id = args.p_pi as string;
          return { ...o };
        case 'srv_request_cancel':
          if (args.p_actor !== uid) throw new Error('not_found');
          if (o.status !== 'cancelled') {
            o.status = 'cancelled';
            o.payment_status = o.payment_status === 'paid'
              ? 'refund_pending'
              : o.stripe_payment_intent_id
              ? 'void_pending'
              : 'voided';
          }
          return {
            order: { ...o },
            action: o.payment_status === 'void_pending'
              ? 'void_pi'
              : o.payment_status === 'refund_pending'
              ? 'refund'
              : 'none',
          };
        case 'srv_begin_stripe_event':
          return processed.has(args.p_id as string);
        case 'srv_finish_stripe_event':
          if (!args.p_error) processed.add(args.p_id as string);
          return;
        case 'srv_confirm_payment':
          confirms++;
          if (args.p_amount !== o.total_cents || args.p_order_id_meta !== oid) return 'mismatch';
          if (['refunded', 'refund_pending', 'refund_failed'].includes(o.payment_status)) {
            return 'already_refunding';
          }
          if (o.status === 'cancelled') {
            o.payment_status = 'refund_pending';
            return 'refund_required';
          }
          if (o.payment_status === 'paid') return 'already_paid';
          o.status = 'confirmed';
          o.payment_status = 'paid';
          return 'confirmed';
        case 'srv_set_refund_id':
          o.stripe_refund_id = args.p_refund_id as string;
          return;
        case 'srv_mark_refund':
          if (args.p_status === 'succeeded') o.payment_status = 'refunded';
          else if (args.p_status === 'failed') o.payment_status = 'refund_failed';
          return;
        case 'srv_mark_voided':
          if (o.payment_status === 'void_pending') o.payment_status = 'voided';
          return;
        case 'srv_record_payment_error':
          return;
        case 'srv_reconcile_candidates':
          return [{ ...o }];
        case 'srv_assign_delivery':
          return;
        default:
          throw new Error(`unexpected rpc ${name}`);
      }
    },
    stripe: {
      createIntent: () => Promise.resolve({ ...pi }),
      retrieveIntent: () => Promise.resolve({ ...pi }),
      cancelIntent: () => {
        voids++;
        if (failVoid) throw new Error('offline');
        pi.status = 'canceled';
        return Promise.resolve({ ...pi });
      },
      createRefund: (request) => {
        refunds++;
        assertEquals(request, {
          params: {
            payment_intent: 'pi_test',
            reason: 'requested_by_customer',
            metadata: { order_id: oid },
          },
          options: { idempotencyKey: `refund_${oid}_0` },
        });
        return Promise.resolve({
          id: 're_test',
          status: 'pending',
          amount: 1500,
          payment_intent: pi.id,
        });
      },
      retrieveRefund: () =>
        Promise.resolve({
          id: 're_test',
          status: 'succeeded',
          amount: 1500,
          payment_intent: pi.id,
        }),
      findIntents: () => Promise.resolve([]),
    },
    async verifyEvent(body, sig) {
      return await stripe.webhooks.constructEventAsync(
        body,
        sig,
        secret,
        undefined,
        Stripe.createSubtleCryptoProvider(),
      ) as unknown as Event;
    },
  };
  return {
    o,
    pi,
    deps,
    counts: () => ({ refunds, voids, confirms }),
    setFailVoid: (v: boolean) => {
      failVoid = v;
    },
  };
}
async function event(
  handler: (r: Request) => Promise<Response>,
  type: string,
  object: unknown,
  id = `evt_${crypto.randomUUID()}`,
) {
  const body = JSON.stringify({ id, type, livemode: false, data: { object } });
  const sig = await stripe.webhooks.generateTestHeaderStringAsync(
    { payload: body, secret },
  );
  return await handler(
    new Request('http://localhost', { method: 'POST', headers: { 'stripe-signature': sig }, body }),
  );
}
Deno.test('order creation is idempotent and cancelled orders never expose a secret', async () => {
  const f = fake(), h = createOrderHandler(f.deps);
  const first = await h(req(input));
  const second = await h(req(input));
  assertEquals(first.status, 200);
  assertEquals(await first.json(), await second.json());
  f.o.status = 'cancelled';
  f.o.payment_status = 'voided';
  const rejected = await h(req(input));
  assertEquals(rejected.status, 409);
  assert(!JSON.stringify(await rejected.json()).includes('secret'));
  assertEquals((await h(req({ ...input, price: 1 }))).status, 400);
});
Deno.test('cancellation persists pending action and retries a failed void', async () => {
  const f = fake();
  f.o.stripe_payment_intent_id = 'pi_test';
  f.setFailVoid(true);
  f.deps.stripe.retrieveIntent = () => Promise.resolve({ ...f.pi, status: 'processing' });
  const h = cancelOrderHandler(f.deps);
  assertEquals((await h(req({ order_id: oid }))).status, 202);
  assertEquals(f.o.payment_status, 'void_pending');
  f.setFailVoid(false);
  assertEquals((await h(req({ order_id: oid }))).status, 200);
  assertEquals(f.o.payment_status, 'voided');
  assertEquals(f.counts().voids, 2);
});
Deno.test('verified Stripe events deduplicate and terminal refunds resist late success', async () => {
  const f = fake();
  f.o.stripe_payment_intent_id = 'pi_test';
  f.o.status = 'cancelled';
  f.o.payment_status = 'void_pending';
  const h = webhookHandler(f.deps);
  assertEquals(
    (await h(
      new Request('http://localhost', {
        method: 'POST',
        body: '{}',
        headers: { 'stripe-signature': 'bad' },
      }),
    )).status,
    400,
  );
  assertEquals((await event(h, 'payment_intent.succeeded', f.pi, 'evt_first')).status, 200);
  assertEquals((await event(h, 'payment_intent.succeeded', f.pi, 'evt_first')).status, 200);
  assertEquals(f.counts().refunds, 1);
  assertEquals(
    (await event(h, 'refund.updated', {
      id: 're_test',
      status: 'succeeded',
      amount: 1500,
      payment_intent: 'pi_test',
    })).status,
    200,
  );
  assertEquals((await event(h, 'payment_intent.succeeded', f.pi)).status, 200);
  assertEquals(f.o.payment_status, 'refunded');
  assertEquals(f.counts().refunds, 1);
});
Deno.test('amount or metadata mismatch is not confirmed', async () => {
  const f = fake();
  f.o.stripe_payment_intent_id = 'pi_test';
  const h = webhookHandler(f.deps);
  assertEquals(
    (await event(h, 'payment_intent.succeeded', { ...f.pi, amount_received: 1 })).status,
    200,
  );
  assertEquals(
    (await event(h, 'payment_intent.succeeded', { ...f.pi, metadata: { order_id: idem } })).status,
    200,
  );
  assertEquals(f.o.payment_status, 'unpaid');
});
Deno.test('reconcile authenticates and pulls a pending refund', async () => {
  const f = fake();
  f.o.status = 'cancelled';
  f.o.payment_status = 'refund_pending';
  f.o.stripe_payment_intent_id = 'pi_test';
  f.o.stripe_refund_id = 're_test';
  const h = reconcileHandler(f.deps, 'strong-secret');
  assertEquals((await h(req({}, { 'x-internal-secret': 'wrong' }))).status, 401);
  assertEquals((await h(req({}, { 'x-internal-secret': 'strong-secret' }))).status, 200);
  assertEquals(f.o.payment_status, 'refunded');
});

Deno.test('void race with successful payment switches to the shared refund', async () => {
  const f = fake();
  f.o.stripe_payment_intent_id = 'pi_test';
  f.pi.status = 'succeeded';
  f.setFailVoid(true);
  const result = await cancelOrderHandler(f.deps)(req({ order_id: oid }));
  assertEquals(result.status, 200);
  assertEquals(f.o.payment_status, 'refund_pending');
  assertEquals(f.counts().refunds, 1);
});
Deno.test('attach race cancels the just-created intent and returns no secret', async () => {
  const f = fake();
  const rpc = f.deps.rpc;
  f.deps.rpc = (name, args) => {
    if (name === 'srv_attach_payment_intent') {
      f.o.status = 'cancelled';
      throw new Error('order_not_payable');
    }
    return rpc(name, args);
  };
  const result = await createOrderHandler(f.deps)(req(input));
  assertEquals(result.status, 409);
  assert(!JSON.stringify(await result.json()).includes('secret'));
  assertEquals(f.counts().voids, 1);
});
Deno.test('unknown attach failure does not void a possibly attached intent', async () => {
  const f = fake();
  const rpc = f.deps.rpc;
  f.deps.rpc = (name, args) => {
    if (name === 'srv_attach_payment_intent') throw new Error('network');
    return rpc(name, args);
  };
  assertEquals((await createOrderHandler(f.deps)(req(input))).status, 502);
  assertEquals(f.counts().voids, 0);
});
Deno.test('duplicate failure events and charge refund cannot downgrade paid or refunded orders', async () => {
  const f = fake();
  f.o.stripe_payment_intent_id = 'pi_test';
  f.o.status = 'confirmed';
  f.o.payment_status = 'paid';
  const h = webhookHandler(f.deps);
  assertEquals((await event(h, 'payment_intent.payment_failed', f.pi)).status, 200);
  assertEquals(f.o.payment_status, 'paid');
  f.o.status = 'cancelled';
  f.o.payment_status = 'refund_pending';
  assertEquals(
    (await event(h, 'refund.failed', {
      id: 're_test',
      status: 'failed',
      amount: 1500,
      payment_intent: 'pi_test',
    })).status,
    200,
  );
  assertEquals(f.o.payment_status, 'refund_failed');
  assertEquals(
    (await event(h, 'charge.refunded', {
      id: 'ch_test',
      amount_refunded: 1500,
      payment_intent: 'pi_test',
    })).status,
    200,
  );
  assertEquals(f.o.payment_status, 'refunded');
});
Deno.test('webhook unexpected database error returns 500 for retry', async () => {
  const f = fake();
  const rpc = f.deps.rpc;
  f.deps.rpc = (name, args) => {
    if (name === 'srv_confirm_payment') throw new Error('database unavailable');
    return rpc(name, args);
  };
  assertEquals((await event(webhookHandler(f.deps), 'payment_intent.succeeded', f.pi)).status, 500);
});
Deno.test('reconcile confirms a missed success and redrives a pending void', async () => {
  const f = fake();
  f.o.stripe_payment_intent_id = 'pi_test';
  f.pi.status = 'succeeded';
  const h = reconcileHandler(f.deps, 'strong-secret');
  assertEquals((await h(req({}, { 'x-internal-secret': 'strong-secret' }))).status, 200);
  assertEquals(f.o.payment_status, 'paid');
  f.o.status = 'cancelled';
  f.o.payment_status = 'void_pending';
  f.pi.status = 'requires_payment_method';
  assertEquals((await h(req({}, { 'x-internal-secret': 'strong-secret' }))).status, 200);
  assertEquals(f.o.payment_status, 'voided');
});
Deno.test('role, owner and picked-up cancellation failures map to expected codes', async () => {
  const f = fake();
  f.deps.auth.sessionStatus = () => Promise.resolve({ verified: true, role: 'driver' });
  assertEquals((await createOrderHandler(f.deps)(req(input))).status, 403);
  f.deps.auth.sessionStatus = () => Promise.resolve({ verified: true, role: 'customer' });
  const rpc = f.deps.rpc;
  f.deps.rpc = (name, args) => {
    if (name === 'srv_request_cancel') throw new Error('not_found');
    return rpc(name, args);
  };
  assertEquals((await cancelOrderHandler(f.deps)(req({ order_id: oid }))).status, 404);
  f.deps.rpc = (name, args) => {
    if (name === 'srv_request_cancel') throw new Error('not_cancellable');
    return rpc(name, args);
  };
  assertEquals((await cancelOrderHandler(f.deps)(req({ order_id: oid }))).status, 409);
});
Deno.test('a missing Stripe intent is treated as voided', async () => {
  const f = fake();
  f.o.stripe_payment_intent_id = 'pi_test';
  f.deps.stripe.cancelIntent = () => {
    throw Object.assign(new Error('missing'), { code: 'resource_missing' });
  };
  assertEquals((await cancelOrderHandler(f.deps)(req({ order_id: oid }))).status, 200);
  assertEquals(f.o.payment_status, 'voided');
});
Deno.test('a refund interrupted after the database commit is retried', async () => {
  const f = fake();
  f.o.status = 'confirmed';
  f.o.payment_status = 'paid';
  f.o.stripe_payment_intent_id = 'pi_test';
  const createRefund = f.deps.stripe.createRefund;
  f.deps.stripe.createRefund = () => {
    throw new Error('network');
  };
  const h = cancelOrderHandler(f.deps);
  assertEquals((await h(req({ order_id: oid }))).status, 202);
  assertEquals(f.o.payment_status, 'refund_pending');
  f.deps.stripe.createRefund = createRefund;
  assertEquals((await h(req({ order_id: oid }))).status, 200);
  assertEquals(f.counts().refunds, 1);
});

Deno.test('webhook rejects oversized streamed bodies before verification', async () => {
  const { deps } = fake();
  let verified = false;
  deps.verifyEvent = () => {
    verified = true;
    throw new Error('unexpected');
  };
  const response = await webhookHandler(deps)(
    new Request('http://localhost', {
      method: 'POST',
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(262145));
          controller.close();
        },
      }),
    }),
  );
  assertEquals(response.status, 400);
  assertEquals(verified, false);
});
