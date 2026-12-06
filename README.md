# InstaSupply — order, pay, deliver, track

One React Native app with two roles, built for the InstaSupply build test. A **customer** orders
building supplies and pays with Stripe (test mode), a **driver** gets the delivery as a push
notification and works through it, and the customer watches the driver on a live map.

[![CI](https://github.com/armaansharmaa/instasupply-build-test/actions/workflows/ci.yml/badge.svg)](https://github.com/armaansharmaa/instasupply-build-test/actions/workflows/ci.yml)

- **App:** Expo SDK 58 (React Native 0.88, New Architecture), Expo Router, TypeScript (strict)
- **Backend:** Supabase: Postgres with row-level security, Auth, Realtime, Edge Functions (Deno),
  pg_cron and pg_net
- **Payments:** Stripe PaymentSheet, confirmed only by a signed webhook
- **Push:** Expo push service over FCM, sent through a database outbox
- **Native code:** `modules/battery-guard`, a battery and low-power module written in Swift and
  Kotlin

The plan I committed before writing any code is in [PLAN.md](PLAN.md). How it holds up against
someone trying to break in is in [SECURITY.md](SECURITY.md).

## Trying it

The hosted backend stays up for at least 14 days after submission. **The test logins (two
customers, two drivers, their passwords and fixed phone codes) are in the submission email**,
not in this public repo.

1. Install the APK from the
   [latest release](https://github.com/armaansharmaa/instasupply-build-test/releases/latest) on an
   Android phone. Allow notifications and location ("Allow all the time") when the app asks.
2. Sign in with an email and password, then enter the phone code. Test numbers never send an
   SMS; the fixed codes are in the email.
3. Pay with Stripe's test card `4242 4242 4242 4242`, any future expiry, any CVC and any postal
   code. `4000 0025 0000 3155` exercises 3-D Secure and `4000 0000 0000 9995` is declined.

### Triggering a test delivery

**With two devices (the real flow):** sign in as a driver on one device and a customer on the
other. Place an order as the customer. The driver who's online with the fewest active deliveries
gets a push notification, even if their app is closed. Tapping it opens the delivery. Slide to
confirm pickup, and the customer's map starts following the driver. Slide again to deliver.

**With one device:** sign in as a driver, then create a paid order for a test customer from your
terminal. You'll need a clone of this repo with the hosted credentials (see Setup):

```bash
deno run -A scripts/trigger-test-delivery.ts --remote --customer customer1
```

That script signs in as the customer through the normal password and phone code flow, orders a
few items and pays with Stripe's test card. To watch the customer's map move without a second
phone, sign in as the customer and let a script drive the route as the driver:

```bash
deno run -A scripts/simulate-driver.ts --remote --driver driver1 --delivery <id> --deliver
```

**Battery warning:** on an Android phone connected over USB, fake a low battery before picking
up a delivery:

```bash
adb shell dumpsys battery unplug && adb shell dumpsys battery set level 15
adb shell dumpsys battery reset   # afterwards
```

## How it works

```mermaid
flowchart LR
  App["React Native app<br/>(customer and driver)"] -->|password + phone code| Auth[Supabase Auth]
  App -->|create-order / cancel-order| EF[Edge Functions]
  EF -->|PaymentIntent, refunds| Stripe
  Stripe -->|signed webhook| EF
  EF -->|locked SQL functions| DB[(Postgres + RLS)]
  DB -->|outbox + pg_net + pg_cron| Push[notify-driver → Expo push → FCM]
  App -->|background location RPC| DB
  DB -->|Realtime, filtered by RLS| App
```

- **Sign-in** is email and password, then a phone code checked on the server. The code challenge
  belongs to the password session that asked for it, works once, and allows five tries in five
  minutes. Until a session has passed it, row-level security returns nothing. A trigger on
  `auth.users` blocks changing the phone, email or password once a phone is enrolled, so neither
  factor can be swapped through the Auth API.
- **Roles:** sign-up always creates a customer. Drivers are created by InstaSupply (here, the seed
  script). Each role only has screens and data for itself.
- **Money:** `create-order` prices the cart from the database, adds a $9.99 delivery fee and 13 %
  HST, and creates the PaymentIntent. The order only becomes paid when Stripe's signed webhook
  says so. Cancelling before pickup voids an unpaid intent or refunds a paid one. The pending
  Stripe action is saved first, so a crash is retried rather than lost, and a job every five
  minutes catches missed webhooks and stuck refunds.
- **Delivery:** paying assigns the order to the online driver with the fewest active deliveries.
  A driver can only have one picked-up delivery at a time, and can only move their own through
  assigned → picked up → delivered.
- **Push:** every assignment writes an outbox row in the same transaction. A trigger sends it
  straight away, and a cron job retries failures and checks Expo's receipts.
- **Tracking:** from pickup to delivery, a background location task (an Android foreground
  service, or iOS background location) sends positions to a validated RPC. The customer's map
  follows them over Realtime.
- **Native module:** `battery-guard` reads battery level, charging state and low-power mode
  using UIDevice and ProcessInfo on iOS, and BatteryManager and PowerManager on Android. The
  driver is warned before pickup when the battery is under 20 % or low-power mode is on.

## Repository

| Path | What's there |
| --- | --- |
| `app/` | Screens (Expo Router): `(auth)`, `(customer)`, `(driver)` |
| `src/` | Features (auth, cart, customer, driver, notifications, tracking), the Supabase client and the UI kit |
| `modules/battery-guard/` | The native module: `ios/*.swift`, `android/**/*.kt` and the TypeScript API |
| `supabase/migrations/` | Schema, RLS, grants and every SQL function |
| `supabase/functions/` | Edge Functions and their Deno tests |
| `supabase/tests/` | pgTAP tests for access rules, payments, OTP and delivery flow |
| `scripts/` | Seeding, test delivery, driver simulation, attack script and hosted deploy |

## Tests

```bash
npm run typecheck && npm run lint && npm run format:check
(cd supabase/functions && deno test --allow-env --allow-net=127.0.0.1 tests)   # payment, OTP and push logic
supabase test db                                                              # access rules and SQL state machines
scripts/attack-smoke.sh                                                       # ~70 break-in attempts against a running stack
```

The payment tests cover pricing and rounding, every state transition, the webhook (including a
late success after a refund, duplicates, and amount or order mismatches), cancel races and the
reconcile job. CI runs all of the above except the attack script.

## Setup

You need a Mac with Xcode, Android Studio, JDK 17, Node, Deno, Docker, and the Supabase, Stripe
and EAS CLIs.

```bash
npm install
cp .env.example .env                                        # app keys (publishable only)
cp supabase/functions/.env.example supabase/functions/.env  # Stripe test key, webhook secret, internal secret
supabase start && supabase db reset                         # local stack, migrations and seed products
deno run -A scripts/seed-users.ts                           # 2 customers + 2 drivers -> .test-logins.local.md
supabase functions serve --env-file supabase/functions/.env
stripe listen --all-snapshot --forward-to http://127.0.0.1:54321/functions/v1/stripe-webhook
npx expo run:ios      # or: npx expo run:android
```

To point the app at the local stack, put the local URL and publishable key in `.env.local`. It
overrides `.env`, and on the Android emulator `127.0.0.1` is rewritten to `10.0.2.2`.

**Hosted:**
1. `supabase link`.
2. Configure the Auth providers and test numbers in the dashboard.
3. Create a Stripe webhook endpoint for `/functions/v1/stripe-webhook`.
4. Fill `supabase/functions/.env.hosted` and run `scripts/deploy-hosted.sh`.
5. Seed the test users with `deno run -A scripts/seed-users.ts --remote`.

**APK:** `eas build -p android --profile preview`. The app's keys come from EAS environment
variables, and `google-services.json` is a secret file variable.

## What's not finished

- **iOS push.** Remote push on iOS needs a paid Apple developer account. On iOS, drivers see new
  deliveries live in the app instead. The brief requires push on Android, and that's done.
- **Force-stopped apps.** Push arrives when the app is in the foreground, in the background, or
  swiped away. After Android's *Settings → Force stop*, Android itself withholds push until the
  app is opened again.
- **Address search.** There's no autocomplete. Typed addresses are geocoded with the device's
  geocoder, or you can use your current location.
- **Account changes.** Password reset and changing email or phone are intentionally blocked by
  the credential lock. Enabling them needs a flow that grants a short-lived change window to a
  verified session.
- **No-show drivers.** Nothing reassigns a delivery when a driver never picks it up. The customer
  can still cancel for a full refund before pickup.
- **Payment scope.** No partial refunds, tips, saved cards, or driver and supplier payouts
  (Stripe Connect).
- **Other.** No dark mode, and a single depot.
- **Credential-lock error code.** When the lock refuses a change, Supabase Auth reports it as
  HTTP 500. The change is still refused.

## How I used AI

I used AI assistants throughout: for the plan, for implementation through agents I briefed and
reviewed, and for adversarial review. [docs/AI_USAGE.md](docs/AI_USAGE.md) summarises what I delegated, what I decided myself,
and where the AI was wrong.
