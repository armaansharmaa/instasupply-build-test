// @ts-nocheck: Deno script is outside the app TypeScript runtime.
/// <reference lib="deno.ns" />
let remote = false;
let customer = 'customer1';
let customerSpecified = false;
for (let i = 0; i < Deno.args.length; i++) {
  if (Deno.args[i] === '--remote' && !remote) remote = true;
  else if (Deno.args[i] === '--customer' && !customerSpecified) {
    customerSpecified = true;
    customer = Deno.args[++i];
  } else {
    throw new Error(
      'Usage: deno run -A scripts/trigger-test-delivery.ts [--remote] [--customer customer1|customer2]',
    );
  }
}
if (!['customer1', 'customer2'].includes(customer)) {
  throw new Error('Customer must be customer1 or customer2');
}
let base = Deno.env.get('SUPABASE_URL'),
  anon = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY'),
  admin = Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if (!remote) {
  const result = await new Deno.Command('supabase', {
    args: ['status', '-o', 'json'],
    stdout: 'piped',
    stderr: 'null',
  }).output();
  if (!result.success) throw new Error('Local Supabase unavailable');
  const status = JSON.parse(new TextDecoder().decode(result.stdout));
  base = status.API_URL;
  anon = status.ANON_KEY;
  admin = status.SERVICE_ROLE_KEY;
  if (!base?.startsWith('http://127.0.0.1:')) {
    throw new Error('Expected local Supabase');
  }
}
if (!base || !anon || !admin) {
  throw new Error('Missing Supabase connection configuration');
}
const envFile = await Deno.readTextFile('supabase/functions/.env');
const stripeKey = envFile.match(/^STRIPE_SECRET_KEY=(.*)$/m)?.[1].trim();
if (!stripeKey || !/^(sk|rk)_test_/.test(stripeKey)) {
  throw new Error('Stripe test key required');
}
// seed-users.ts writes the credentials it created; keep hosted and local ones apart.
const loginFile = await Deno.readTextFile(
  remote ? '.test-logins.hosted.md' : '.test-logins.local.md',
);
const email = `${customer}@instasupply.test`;
const line = loginFile.split('\n').find((l) => l.includes(`| ${email} |`));
const password = line?.split('|')[3]?.trim();
if (!password) throw new Error('Seed credentials missing');
async function post(
  path: string,
  body: unknown,
  token: string,
  headers: Record<string, string> = {},
) {
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      apikey: anon!,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} failed (${res.status})`);
  return await res.json();
}
async function rows(table: string, query: string) {
  const res = await fetch(`${base}/rest/v1/${table}?${query}`, {
    headers: { apikey: admin!, Authorization: `Bearer ${admin}` },
  });
  if (!res.ok) throw new Error(`${table} query failed (${res.status})`);
  return await res.json();
}
const session = await post(
  '/auth/v1/token?grant_type=password',
  {
    email,
    password,
  },
  anon,
);
const challenge = await post(
  '/functions/v1/otp-challenge',
  {
    purpose: 'login',
  },
  session.access_token,
);
const verification = await post(
  '/functions/v1/otp-verify',
  {
    challenge_id: challenge.challenge_id,
    code: customer === 'customer1' ? '123456' : '234567',
  },
  session.access_token,
);
if (!verification.verified) throw new Error('OTP verification failed');
const products: { id: string }[] = await rows('products', 'select=id&is_active=eq.true');
if (products.length < 2) throw new Error('Need at least two active products');
for (let i = products.length - 1; i > 0; i--) {
  const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
  [products[i], products[j]] = [products[j], products[i]];
}
const created = await post(
  '/functions/v1/create-order',
  {
    items: products.slice(0, Math.min(3, products.length)).map((p) => ({
      product_id: p.id,
      quantity: 1,
    })),
    dropoff: {
      address: '100 King St W, Toronto, ON',
      lat: 43.6487,
      lng: -79.3817,
    },
  },
  session.access_token,
  { 'Idempotency-Key': crypto.randomUUID() },
);
const orderId = created.order_id;
const orders = await rows('orders', `id=eq.${orderId}&select=stripe_payment_intent_id`);
if (!orders[0]?.stripe_payment_intent_id) {
  throw new Error('PaymentIntent missing');
}
const confirmation = await fetch(
  `https://api.stripe.com/v1/payment_intents/${encodeURIComponent(
    orders[0].stripe_payment_intent_id,
  )}/confirm`,
  {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${stripeKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ payment_method: 'pm_card_visa' }),
  },
);
if (!confirmation.ok) {
  throw new Error(`Stripe confirmation failed (${confirmation.status})`);
}
const intent = await confirmation.json();
if (intent.status !== 'succeeded') {
  throw new Error('PaymentIntent did not succeed');
}
for (let i = 0; i < 60; i++) {
  const result = await rows('orders', `id=eq.${orderId}&select=short_code,payment_status`);
  const deliveries = await rows('deliveries', `order_id=eq.${orderId}&select=id,driver_first_name`);
  if (result[0]?.payment_status === 'paid' && deliveries[0]?.driver_first_name) {
    console.log(
      `order ${result[0].short_code} paid → delivery ${
        deliveries[0].id
      } assigned to ${deliveries[0].driver_first_name}`,
    );
    Deno.exit(0);
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
throw new Error('Timed out waiting for paid order and assignment');
