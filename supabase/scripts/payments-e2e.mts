import Stripe from "npm:stripe@18";

const decoder = new TextDecoder();
const envPath = "supabase/functions/.env";
let envText = await Deno.readTextFile(envPath);
function getEnv(name: string) {
  const match = envText.match(new RegExp(`^${name}=(.*)$`, "m"));
  if (!match) throw new Error(`Missing ${name}`);
  return match[1].trim();
}
function setEnv(name: string, value: string) {
  const line = `${name}=${value}`;
  if (new RegExp(`^${name}=`, "m").test(envText)) {
    envText = envText.replace(new RegExp(`^${name}=.*$`, "m"), line);
  } else envText += `\n${line}\n`;
}
const stripeKey = getEnv("STRIPE_SECRET_KEY");
if (!stripeKey.startsWith("rk_test_") && !stripeKey.startsWith("sk_test_")) {
  throw new Error("Stripe TEST key required");
}
const stripe = new Stripe(stripeKey, {
  httpClient: Stripe.createFetchHttpClient(),
});
const statusProcess = await new Deno.Command("supabase", {
  args: ["status", "-o", "json"],
  stdout: "piped",
  stderr: "null",
}).output();
if (!statusProcess.success) throw new Error("Local stack unavailable");
const status = JSON.parse(decoder.decode(statusProcess.stdout));
const base: string = status.API_URL,
  anon: string = status.ANON_KEY,
  admin: string = status.SERVICE_ROLE_KEY;
if (!base.startsWith("http://127.0.0.1:")) {
  throw new Error("Refusing non-local Supabase");
}
const credentials = await Deno.readTextFile(".test-logins.local.md");
function password(email: string) {
  const line = credentials.split("\n").find((l) => l.includes(`| ${email} |`));
  const value = line?.split("|")[3]?.trim();
  if (!value) throw new Error("Seed credentials missing");
  return value;
}
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function request(
  path: string,
  body: unknown,
  token = anon,
  headers: Record<string, string> = {},
) {
  const r = await fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      apikey: anon,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : null };
}
function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
async function login(email: string, code: string) {
  const login = await request("/auth/v1/token?grant_type=password", {
    email,
    password: password(email),
  });
  ensure(login.status === 200, "login failed");
  const token: string = login.data.access_token;
  const challenge = await request("/functions/v1/otp-challenge", {
    purpose: "login",
  }, token);
  ensure(
    challenge.status === 200,
    `OTP challenge failed (${challenge.status})`,
  );
  const verified = await request("/functions/v1/otp-verify", {
    challenge_id: challenge.data.challenge_id,
    code,
  }, token);
  ensure(
    verified.status === 200 && verified.data.verified,
    `OTP verification failed (${verified.status})`,
  );
  return token;
}
async function rows(table: string, query: string) {
  const r = await fetch(`${base}/rest/v1/${table}?${query}`, {
    headers: { apikey: admin, Authorization: `Bearer ${admin}` },
  });
  ensure(r.ok, "admin query failed");
  return await r.json();
}
async function order(id: string) {
  return (await rows("orders", `id=eq.${id}&select=*`))[0];
}
async function until<T>(
  fn: () => Promise<T | null>,
  label: string,
): Promise<T> {
  for (let i = 0; i < 40; i++) {
    const found = await fn();
    if (found) return found;
    await sleep(1000);
  }
  throw new Error(`Timed out: ${label}`);
}
async function eventFor(pi: string, type: Stripe.Event.Type) {
  return await until(async () => {
    const events = await stripe.events.list({ type, limit: 100 });
    return events.data.find((event) => {
      const object = event.data.object as unknown as {
        id?: string;
        payment_intent?: string | { id: string };
      };
      return object.id === pi || object.payment_intent === pi ||
        (typeof object.payment_intent === "object" &&
          object.payment_intent?.id === pi);
    }) ?? null;
  }, `event ${type}`);
}
async function sendEvent(event: Stripe.Event) {
  const payload = JSON.stringify(event);
  const signature = await stripe.webhooks.generateTestHeaderStringAsync({
    payload,
    secret: getEnv("STRIPE_WEBHOOK_SECRET"),
  });
  const response = await fetch(`${base}/functions/v1/stripe-webhook`, {
    method: "POST",
    headers: {
      "stripe-signature": signature,
      "content-type": "application/json",
    },
    body: payload,
  });
  ensure(response.ok, `webhook returned ${response.status}`);
}
let listener: Deno.ChildProcess | undefined;
let server: Deno.ChildProcess | undefined;
let relay = false;
let listenerLog = "";
const requireForwarding =
  Deno.env.get("PAYMENTS_E2E_REQUIRE_FORWARDING") === "1";
try {
  const secretResult = await new Deno.Command("stripe", {
    args: [
      "listen",
      "--all-snapshot",
      "--forward-to",
      `${base}/functions/v1/stripe-webhook`,
      "--print-secret",
    ],
    stdout: "piped",
    stderr: "null",
  }).output();
  const secret = decoder.decode(secretResult.stdout).trim();
  if (!secretResult.success || !secret.startsWith("whsec_")) relay = true;
  else {
    setEnv("STRIPE_WEBHOOK_SECRET", secret);
    listener = new Deno.Command("stripe", {
      args: [
        "listen",
        "--all-snapshot",
        "--skip-update",
        "--forward-to",
        `${base}/functions/v1/stripe-webhook`,
      ],
      stdout: "piped",
      stderr: "piped",
    }).spawn();
    const child = listener;
    let resolveReady!: (ready: boolean) => void;
    const ready = new Promise<boolean>((resolve) => {
      resolveReady = resolve;
    });
    let ended = 0;
    async function readListener(stream: ReadableStream<Uint8Array>) {
      const reader = stream.getReader();
      try {
        while (true) {
          const next = await reader.read();
          if (next.done) break;
          listenerLog = (listenerLog + decoder.decode(next.value)).slice(
            -32768,
          );
          if (listenerLog.includes("Ready!")) resolveReady(true);
        }
      } catch { /* Listener stopped. */ }
      ended++;
      if (ended === 2) resolveReady(false);
    }
    void readListener(child.stdout);
    void readListener(child.stderr);
    if (!await Promise.race([ready, sleep(45000).then(() => false)])) {
      try {
        child.kill("SIGTERM");
      } catch { /* Already stopped. */ }
      await child.status;
      relay = true;
      listener = undefined;
    } else {
      // A logged-in CLI can point at a different Stripe sandbox from the API key.
      // Prove it actually receives events produced by that key before using it.
      const probe = await stripe.paymentIntents.create({
        amount: 100,
        currency: "cad",
        payment_method_types: ["card"],
      });
      try {
        const probeEvent = await eventFor(probe.id, "payment_intent.created");
        for (let i = 0; i < 20 && !listenerLog.includes(probeEvent.id); i++) {
          await sleep(1000);
        }
        if (!listenerLog.includes(probeEvent.id)) {
          child.kill("SIGTERM");
          await child.status;
          listener = undefined;
          relay = true;
        }
      } finally {
        await stripe.paymentIntents.cancel(probe.id);
      }
    }
  }
  if (relay && requireForwarding) {
    throw new Error("Stripe CLI forwarding unavailable; relay disabled");
  }
  if (relay) {
    setEnv(
      "STRIPE_WEBHOOK_SECRET",
      `whsec_${crypto.randomUUID().replaceAll("-", "")}${
        crypto.randomUUID().replaceAll("-", "")
      }`,
    );
  }
  try {
    getEnv("INTERNAL_FUNCTION_SECRET");
  } catch {
    setEnv(
      "INTERNAL_FUNCTION_SECRET",
      crypto.randomUUID().replaceAll("-", "") +
        crypto.randomUUID().replaceAll("-", ""),
    );
  }
  await Deno.writeTextFile(envPath, envText, { mode: 0o600 });
  server = new Deno.Command("supabase", {
    args: ["functions", "serve", "--env-file", envPath],
    stdout: "null",
    stderr: "null",
  }).spawn();
  await until(async () => {
    try {
      const r = await request("/functions/v1/reconcile", {}, anon, {
        "x-internal-secret": "incorrect",
      });
      return r.status === 401 ? true : null;
    } catch {
      return null;
    }
  }, "Edge Functions ready");
  const customer = await login("customer1@instasupply.test", "123456");
  const customer2 = await login("customer2@instasupply.test", "234567");
  const driver = await login("driver1@instasupply.test", "345678");
  const products = await rows(
    "products",
    "select=id&is_active=eq.true&order=sort_order&limit=2",
  );
  ensure(products.length === 2, "seed products missing");
  const input = {
    items: products.map((p: { id: string }) => ({
      product_id: p.id,
      quantity: 1,
    })),
    dropoff: { address: "123 Test Street Toronto", lat: 43.65, lng: -79.38 },
  };
  async function create(key: string) {
    return await request("/functions/v1/create-order", input, customer, {
      "Idempotency-Key": key,
    });
  }
  async function pay(id: string) {
    const current = await order(id);
    const pi = await stripe.paymentIntents.confirm(
      current.stripe_payment_intent_id,
      { payment_method: "pm_card_visa" },
    );
    ensure(pi.status === "succeeded", "Stripe PI did not succeed");
    const evt = await eventFor(pi.id, "payment_intent.succeeded");
    if (relay) await sendEvent(evt);
    await until(
      async () => (await order(id)).payment_status === "paid" ? true : null,
      "payment confirmed",
    );
    return { pi, evt };
  }
  console.log("| Scenario | Result |\n|---|---|");
  const key = crypto.randomUUID();
  const first = await create(key);
  ensure(
    first.status === 200,
    `create-order failed (${first.status}, ${
      first.data?.error?.code ?? "unknown"
    })`,
  );
  const again = await create(key);
  ensure(
    again.status === 200 && again.data.order_id === first.data.order_id &&
      again.data.client_secret === first.data.client_secret,
    "idempotent retry mismatch",
  );
  console.log("| Idempotent create | PASS — same order and client secret |");
  const { pi, evt } = await pay(first.data.order_id);
  const paid = await order(first.data.order_id);
  const deliveries = await rows(
    "deliveries",
    `order_id=eq.${first.data.order_id}&select=status,driver_id`,
  );
  ensure(
    paid.status === "confirmed" && paid.payment_status === "paid" &&
      deliveries.length === 1 && deliveries[0].status === "assigned" &&
      deliveries[0].driver_id,
    "paid assignment mismatch",
  );
  await sendEvent(evt);
  ensure(
    (await rows("deliveries", `order_id=eq.${first.data.order_id}&select=id`))
      .length === 1,
    "duplicate created delivery",
  );
  console.log(
    "| Paid + duplicate webhook | PASS — confirmed/paid, one assigned delivery |",
  );
  const second = await create(crypto.randomUUID());
  ensure(second.status === 200, "second create failed");
  const unpaid = await order(second.data.order_id);
  const cancelled = await request("/functions/v1/cancel-order", {
    order_id: second.data.order_id,
  }, customer);
  ensure(
    cancelled.status === 200 || cancelled.status === 202,
    "unpaid cancel failed",
  );
  const cancelEvt = await eventFor(
    unpaid.stripe_payment_intent_id,
    "payment_intent.canceled",
  );
  if (relay) await sendEvent(cancelEvt);
  await until(
    async () =>
      (await order(second.data.order_id)).payment_status === "voided"
        ? true
        : null,
    "voided",
  );
  console.log("| Unpaid cancellation | PASS — voided |");
  const paidCancel = await request("/functions/v1/cancel-order", {
    order_id: first.data.order_id,
  }, customer);
  ensure(
    paidCancel.status === 200 || paidCancel.status === 202,
    "paid cancel failed",
  );
  const refundEvt = await eventFor(pi.id, "charge.refunded");
  if (relay) await sendEvent(refundEvt);
  const refundCreatedEvt = !relay
    ? await eventFor(pi.id, "refund.created")
    : null;
  const refunded = await until(async () => {
    const o = await order(first.data.order_id);
    return o.payment_status === "refunded" ? o : null;
  }, "refunded");
  ensure(
    refunded.refunded_amount_cents === refunded.total_cents,
    "refund total mismatch",
  );
  const twice = await request("/functions/v1/cancel-order", {
    order_id: first.data.order_id,
  }, customer);
  ensure(
    twice.status === 200 && twice.data.action === "none",
    "repeat cancellation not terminal",
  );
  console.log("| Paid cancellation | PASS — full refund, repeat is no-op |");
  const extra = await request(
    "/functions/v1/create-order",
    { ...input, price: 1 },
    customer,
    { "Idempotency-Key": crypto.randomUUID() },
  );
  const other = await request("/functions/v1/cancel-order", {
    order_id: first.data.order_id,
  }, customer2);
  const driverResult = await request(
    "/functions/v1/create-order",
    input,
    driver,
    { "Idempotency-Key": crypto.randomUUID() },
  );
  ensure(
    extra.status === 400 && other.status === 404 && driverResult.status === 403,
    `security checks returned ${extra.status}/${other.status}/${driverResult.status}`,
  );
  console.log("| Tampering, IDOR, driver role | PASS — 400/404/403 |");
  const wrong = await request("/functions/v1/reconcile", {}, anon, {
    "x-internal-secret": "wrong",
  });
  const right = await request("/functions/v1/reconcile", {}, anon, {
    "x-internal-secret": getEnv("INTERNAL_FUNCTION_SECRET"),
  });
  ensure(
    wrong.status === 401 && right.status === 200,
    `reconcile returned ${wrong.status}/${right.status}`,
  );
  console.log("| Reconcile authentication | PASS — 401/200 |");
  if (!relay) {
    const events = [evt, cancelEvt, refundCreatedEvt!, refundEvt];
    const statuses = await until(async () => {
      const log = listenerLog.replace(/\x1b\[[0-9;]*m/g, "");
      const lines = log.split(/\r?\n/);
      const found = events.map((e) => {
        const line = lines.find((l) => l.includes(e.id) && /<--/.test(l));
        return line?.match(/\[(\d{3})\]/)?.[1];
      });
      return found.every(Boolean) ? found : null;
    }, "Stripe CLI delivery statuses");
    for (let i = 0; i < events.length; i++) {
      ensure(
        statuses[i] === "200",
        `${events[i].type} forwarded HTTP ${statuses[i]}`,
      );
      console.log(`${events[i].type} → HTTP ${statuses[i]}`);
    }
  }
  console.log(
    `Webhook path: ${
      relay ? "relay" : "Stripe CLI forwarding (--all-snapshot)"
    }`,
  );
} catch (error) {
  console.error(
    `E2E failed: ${error instanceof Error ? error.message : "unknown error"}`,
  );
  Deno.exitCode = 1;
} finally {
  for (const child of [server, listener]) {
    if (child) {
      try {
        child.kill("SIGTERM");
      } catch { /* Already stopped. */ }
      await child.status;
    }
  }
}
