import Stripe from 'npm:stripe@18';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { env } from '../env.ts';
import { adminClient } from '../supabaseAdmin.ts';
import { type Event, type Intent, type Order, type PaymentDeps, type Refund } from './handlers.ts';

export function dependencies(): PaymentDeps & {
  verifyEvent: (body: string, signature: string) => Promise<Event>;
} {
  const { url, anonKey } = env();
  const admin = adminClient();
  const key = Deno.env.get('STRIPE_SECRET_KEY');
  if (!key || !key.startsWith('rk_test_') && !key.startsWith('sk_test_')) {
    throw new Error('Stripe test key required');
  }
  const stripe = new Stripe(key, { httpClient: Stripe.createFetchHttpClient() });
  return {
    now: Date.now,
    auth: {
      async getUser(jwt) {
        const { data, error } = await admin.auth.getUser(jwt);
        return error ? null : data.user;
      },
      async sessionStatus(jwt) {
        const user = createClient(url, anonKey, {
          global: { headers: { Authorization: `Bearer ${jwt}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data, error } = await user.rpc('session_status');
        if (error) throw new Error('session_status_failed');
        return data;
      },
    },
    async rpc(name, args) {
      const { data, error } = await admin.rpc(name, args);
      if (error) throw new Error(error.message);
      return data;
    },
    async getOrder(id) {
      const { data, error } = await admin.from('orders').select('*').eq('id', id).maybeSingle();
      if (error) throw new Error('order_read_failed');
      return data as Order | null;
    },
    stripe: {
      async createIntent(params, key) {
        return await stripe.paymentIntents.create(params, { idempotencyKey: key }) as Intent;
      },
      async retrieveIntent(id) {
        return await stripe.paymentIntents.retrieve(id) as Intent;
      },
      async cancelIntent(id) {
        return await stripe.paymentIntents.cancel(id) as Intent;
      },
      async createRefund(request) {
        return await stripe.refunds.create(request.params, request.options) as Refund;
      },
      async retrieveRefund(id) {
        return await stripe.refunds.retrieve(id) as Refund;
      },
      async findIntents(id) {
        const result = await stripe.paymentIntents.search({
          query: `metadata['order_id']:'${id}'`,
          limit: 100,
        });
        return result.data as Intent[];
      },
    },
    async verifyEvent(body, signature) {
      const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
      if (!secret) throw new Error('missing_webhook_secret');
      return await stripe.webhooks.constructEventAsync(
        body,
        signature,
        secret,
        undefined,
        Stripe.createSubtleCryptoProvider(),
      ) as unknown as Event;
    },
  };
}
