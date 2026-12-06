/// <reference lib="deno.ns" />
// Remote configuration: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TEST_DRIVER_EMAIL,
// TEST_DRIVER_PASSWORD and TEST_DRIVER_OTP. Never use a service-role key here.
let remote = false;
let driver = 'driver1';
let deliveryId: string | undefined;
let deliverOnArrival = false;
for (let i = 0; i < Deno.args.length; i++) {
  const arg = Deno.args[i];
  if (arg === '--remote') remote = true;
  else if (arg === '--deliver') deliverOnArrival = true;
  else if (arg === '--driver' && Deno.args[i + 1] && !Deno.args[i + 1].startsWith('--'))
    driver = Deno.args[++i];
  else if (arg === '--delivery' && Deno.args[i + 1] && !Deno.args[i + 1].startsWith('--'))
    deliveryId = Deno.args[++i];
  else
    throw new Error(
      'Usage: deno run -A scripts/simulate-driver.ts [--remote] [--driver driver1|driver2] [--delivery id] [--deliver]',
    );
}
if (!['driver1', 'driver2'].includes(driver)) throw new Error('Driver must be driver1 or driver2');
let base = Deno.env.get('SUPABASE_URL');
let anon = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY');
let email = Deno.env.get('TEST_DRIVER_EMAIL');
let password = Deno.env.get('TEST_DRIVER_PASSWORD');
let otp = Deno.env.get('TEST_DRIVER_OTP');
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
  if (!base?.startsWith('http://127.0.0.1:')) throw new Error('Expected local Supabase');
  email = `${driver}@instasupply.test`;
  const login = await Deno.readTextFile('.test-logins.local.md');
  const line = login.split('\n').find((row) => row.includes(`| ${email} |`));
  password = line?.split('|')[3]?.trim();
  otp = driver === 'driver1' ? '345678' : '456789';
}
if (!base || !anon || !email || !password || !otp)
  throw new Error('Missing driver or Supabase configuration');
const apiUrl = base;
const apiKey = anon;
async function request(path: string, token: string, body?: unknown) {
  const response = await fetch(`${apiUrl}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    // Surface the server's error code (e.g. finish_current_delivery) but never echo tokens.
    const detail = await response.json().catch(() => ({}));
    const code = detail?.error?.code ?? detail?.message ?? detail?.error_code ?? 'unknown_error';
    throw new Error(`${path.split('?')[0]} failed (${response.status}: ${code})`);
  }
  return response.status === 204 ? null : await response.json();
}
const session = await request('/auth/v1/token?grant_type=password', apiKey, { email, password });
const token: string = session.access_token;
const challenge = await request('/functions/v1/otp-challenge', token, { purpose: 'login' });
const verified = await request('/functions/v1/otp-verify', token, {
  challenge_id: challenge.challenge_id,
  code: otp,
});
if (!verified.verified) throw new Error('OTP verification failed');
const filter = deliveryId ? `id=eq.${encodeURIComponent(deliveryId)}` : 'status=eq.picked_up';
const deliveries = await request(
  `/rest/v1/deliveries?select=id,status,pickup_lat,pickup_lng,dropoff_lat,dropoff_lng&driver_id=eq.${encodeURIComponent(session.user.id)}&${filter}`,
  token,
);
if (deliveries.length !== 1)
  throw new Error('Expected one matching delivery assigned to this driver');
const delivery = deliveries[0];
if (delivery.status === 'assigned' && deliveryId) {
  await request('/rest/v1/rpc/driver_advance_delivery', token, {
    p_delivery: delivery.id,
    p_to: 'picked_up',
  });
} else if (delivery.status !== 'picked_up')
  throw new Error('Delivery must be assigned or picked up');
type Point = { lat: number; lng: number };
const points: Point[] = [
  { lat: delivery.pickup_lat, lng: delivery.pickup_lng },
  { lat: 43.64, lng: -79.4145 },
  { lat: 43.642, lng: -79.41 },
  { lat: 43.644, lng: -79.404 },
  { lat: 43.646, lng: -79.397 },
  { lat: 43.6475, lng: -79.39 },
  { lat: delivery.dropoff_lat, lng: delivery.dropoff_lng },
];
const radians = (degrees: number) => (degrees * Math.PI) / 180;
function distance(a: Point, b: Point) {
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 12742000 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}
function heading(a: Point, b: Point) {
  const y = Math.sin(radians(b.lng - a.lng)) * Math.cos(radians(b.lat));
  const x =
    Math.cos(radians(a.lat)) * Math.sin(radians(b.lat)) -
    Math.sin(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.cos(radians(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
console.log(`Simulating delivery ${delivery.id} along the route`);
for (let segment = 0; segment < points.length - 1; segment++) {
  const from = points[segment];
  const to = points[segment + 1];
  const steps = Math.max(1, Math.ceil(distance(from, to) / 36));
  for (let step = segment === 0 ? 0 : 1; step <= steps; step++) {
    const progress = step / steps;
    await request('/rest/v1/rpc/upsert_driver_location', token, {
      p_delivery: delivery.id,
      p_lat: from.lat + (to.lat - from.lat) * progress,
      p_lng: from.lng + (to.lng - from.lng) * progress,
      p_heading: heading(from, to),
      p_speed: 12,
      p_accuracy: 10,
      p_recorded_at: new Date().toISOString(),
    });
    if (segment !== points.length - 2 || step !== steps)
      await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}
console.log('Reached dropoff');
// Without --deliver the delivery stays picked up, so you can finish it in the app with the slider.
if (deliverOnArrival) {
  await request('/rest/v1/rpc/driver_advance_delivery', token, {
    p_delivery: delivery.id,
    p_to: 'delivered',
  });
  console.log('Marked delivered');
}
