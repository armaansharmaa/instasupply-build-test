# InstaSupply Build Test — Plan

**Stack:** Expo SDK 58 (React Native, dev builds), Supabase (Postgres + RLS, Auth, Realtime, Edge Functions, pg_cron/pg_net), Stripe test mode (PaymentSheet), Expo Push (FCM v1), react-native-maps, and our own Swift/Kotlin native module.

## 1. Tables and who can read or write each one
Clients have **no INSERT/UPDATE/DELETE** on business tables. Every change goes through an Edge Function or a locked Postgres function that checks the caller. Every policy also requires a **verified session**: password **and** phone OTP completed for *this* session. The anon role has no access.

| Table | Customer | Driver | Server only |
|---|---|---|---|
| `profiles` (role, name, phone) | read own; edit own name | read own; edit own name | create (role always `customer`); set `driver` |
| `driver_state` (online) | — | read own; toggle via RPC | — |
| `products`, `depots` | read | read | seed |
| `orders` (totals, status, payment status, Stripe IDs) | read own | — | create, confirm, cancel, refund |
| `order_items` (price snapshots) | read own | — | create |
| `deliveries` (address, first names, items snapshot) | read own | read assigned; advance via RPC (assigned → picked up → delivered) | create, assign, cancel |
| `driver_locations` (latest point) | read own delivery **only while picked up** | write own via validated RPC | — |
| `push_tokens` | own, via RPC | own, via RPC | read to send |
| `private.*` (verified sessions, OTP challenges, Stripe events, push outbox, audit) | — | — | all (not exposed by the API) |

## 2. How the money moves
1. `create-order` **re-prices the cart from the database** (cents, CAD; subtotal + $9.99 delivery + 13 % HST). It creates a `pending_payment` order, protected by an idempotency key per checkout.
2. It then creates a Stripe **PaymentIntent** (card, automatic capture) and returns only its client secret. Card entry happens inside Stripe PaymentSheet; card data never reaches us.
3. The order is **confirmed only by the signed `payment_intent.succeeded` webhook**. The webhook checks the amount, currency and order ID, then in one transaction marks the order paid, creates the delivery and assigns a driver. A push is sent through a durable outbox.
4. **Cancel**, allowed until pickup:
   - unpaid → PaymentIntent cancelled
   - paid → full refund
   - after pickup → refused

   The DB records the pending Stripe action (`void_pending`/`refund_pending`) *before* calling Stripe, so a crash is retried, never lost.
5. Out of scope: payouts to drivers and suppliers (Stripe Connect).

**What can go wrong → handling**

| Problem | Handling |
|---|---|
| Tampered prices or extra fields | Rejected. |
| Double taps or retries | Same order, same PaymentIntent. |
| Duplicate, late or out-of-order webhooks | Deduplicated by event ID. Transitions are monotonic: `paid` is never downgraded, `refunded` is terminal. |
| Forged webhooks | Fail signature verification. |
| App closed after paying | The webhook still confirms. A 5-minute reconcile job catches missed webhooks. |
| Cancel racing a successful payment | Falls back to a refund. A late success on a cancelled order is refunded **once**. All refund paths share one request builder and idempotency key. |
| Cancelled orders | Never return a payable client secret. |
| Declined card or 3DS | Retried on the same PaymentIntent. |
| Failed refund | Tracked (`refund_failed`), retried with a new key only after Stripe confirms the failure, then flagged. The app shows the refund state truthfully. |
| Abandoned checkouts | Voided after 30 minutes. |
| No driver online | The delivery waits and is assigned when a driver comes online. The customer can cancel for a full refund. |

## 3. Key flows
- **Sign-in:**
  1. Email + password gives session A.
  2. `otp-challenge` sends a Supabase phone OTP to the **enrolled** phone (test numbers work).
  3. `otp-verify` checks the code with Supabase Auth and **atomically consumes** a single-use challenge bound to session A (5 attempts, 5 minutes). Only then is A marked verified.
  4. A trigger on `auth.users` **blocks phone, email and password changes** once a phone is enrolled, so neither factor can be swapped out through the Auth API.
- **Realtime:** RLS-filtered `postgres_changes` on orders, deliveries and locations.
- **Push:** a delivery assignment writes an outbox row, then `notify-driver` sends an Expo push (high priority). Failures are retried and receipts checked. Tapping it opens the delivery, even from a cold start.
- **Tracking:** after pickup, a background location task (Android foreground service, iOS background mode) writes through a validated RPC. The customer's map animates the driver.
- **Battery:** `battery-guard` (Swift `UIDevice`/`ProcessInfo`, Kotlin `BatteryManager`/`PowerManager`). A warning appears before pickup if the battery is under 20 % or low-power mode is on.

## 4. Assumptions
1. Public sign-up creates **customers** only. Drivers are provisioned by InstaSupply (admin script). Nobody can change their own role.
2. The phone OTP is required at sign-up (enrolment) and **at every sign-in**. Supabase's built-in phone MFA can't use test numbers, so the second factor is enforced server-side (see §3).
3. Email confirmation is off; the phone proves possession. Password reset and email/phone changes are locked (out of scope).
4. One Toronto depot, CAD, flat $9.99 delivery fee, 13 % Ontario HST. Automatic capture with a full refund on cancel. No partial refunds or tips.
5. The customer can cancel until the driver marks the order picked up.
6. Delivery goes automatically to the online driver with the fewest active deliveries. A driver may hold several assigned deliveries but only **one picked up at a time**. No accept/decline step and no automatic reassignment.
7. "Fully closed" means swiped away from Recents. After an Android **Force stop**, the OS blocks push until the app is reopened. Push is required on Android only; on iOS the driver sees new deliveries in real time.
8. Location is shared only between pickup and delivery, and only the latest point is kept.
9. The native module is hand-written Swift/Kotlin on the Expo Modules API (the framework's module system). No battery library is used.
10. Addresses use the device's built-in geocoder (no autocomplete). The backend runs on Supabase Pro so it isn't paused during the 14-day review.
