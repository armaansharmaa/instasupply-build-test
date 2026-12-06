# Security review

| Attack | Defence | Test |
| --- | --- | --- |
| Anonymous or password-only data access | Grants, RLS and session-bound OTP verification | pgTAP; attack smoke |
| Role escalation, cross-customer reads or direct order writes | Column grants, ownership policies, server-only mutations | pgTAP; attack smoke |
| Price manipulation, forged or replayed payments | Strict request schema, server pricing, signed and deduplicated Stripe events, amount checks | Deno; pgTAP; attack smoke |
| Unauthorised cancellation, driver transition or location | Owner, role and state checks | pgTAP; attack smoke (driver transition uses isolated pgTAP fixtures) |
| OTP brute force or reuse | Password session binding, one-use expiry, five attempts per challenge and five challenges per user per 15 minutes | Deno; pgTAP; attack smoke |
| Internal endpoint or privileged RPC abuse | Internal secret; `srv_*` restricted to `service_role`; empty security-definer search paths | pgTAP; attack smoke |
| Oversized unauthenticated webhook | Streaming 256 KiB limit before Stripe signature verification | Deno |

## Running the smoke test

Start the local stack and serve functions with `supabase functions serve --env-file supabase/functions/.env` if needed. Seed the four test accounts with `scripts/seed-users.ts` and keep `.test-logins.local.md` private. Then run `scripts/attack-smoke.sh`; it uses curl and jq, never prints credentials, and does not create orders. The cancel-after-pickup, location-spoofing and foreign-location checks need customer1 to have a picked-up delivery (create one with `scripts/trigger-test-delivery.ts` and `scripts/simulate-driver.ts`); without one they are reported as skipped. Driver ownership is tested against a completed foreign delivery when one is available. To probe assigned-to-delivered, provide `ATTACK_ASSIGNED_DELIVERY_ID` for a disposable delivery assigned to driver1; a broken state check could advance it. Both cases also run transactionally in pgTAP. Otherwise the script does not advance deliveries and reports skipped checks explicitly. Failed login/OTP prerequisites fail the run. Test logins and challenges consume shared Auth/OTP rate limits; allow the 15-minute window to expire before rerunning if throttled.

For a **test environment only**, `scripts/attack-smoke.sh --remote` reads `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from `.env`. Supply `CUSTOMER1_EMAIL`, `CUSTOMER1_PASSWORD`, `CUSTOMER1_OTP`, and the equivalent variables for `CUSTOMER2`, `DRIVER1`, and `DRIVER2` in the environment. The test deliberately attempts credential updates, cancellations and wrong OTPs; never point it at real customer accounts.

## Effective public RPC grants

| Role | Executable functions |
| --- | --- |
| `anon` | None |
| `authenticated` | `session_status`, `set_driver_online`, `driver_advance_delivery`, `upsert_driver_location`, `register_push_token`, `unregister_push_token` |
| `service_role` | `srv_assign_delivery`, `srv_attach_payment_intent`, `srv_begin_otp_attempt`, `srv_begin_stripe_event`, `srv_bump_refund_attempt`, `srv_claim_orphan_pi`, `srv_complete_otp_challenge`, `srv_confirm_payment`, `srv_create_otp_challenge`, `srv_create_pending_order`, `srv_delete_push_token`, `srv_finish_stripe_event`, `srv_mark_orphan_swept`, `srv_mark_refund`, `srv_mark_voided`, `srv_outbox_claim`, `srv_outbox_finish_receipt`, `srv_outbox_mark_failed`, `srv_outbox_mark_sent`, `srv_outbox_mark_skipped`, `srv_outbox_pending_receipts`, `srv_reconcile_candidates`, `srv_record_payment_error`, `srv_request_cancel`, `srv_reset_test_user_password`, `srv_set_refund_id` |

## Limitations

- Auth currently returns HTTP 500 when the credential-lock trigger refuses a change; the original credentials remain unchanged.
- `srv_reset_test_user_password` is service-role only and restricted to four test emails. Treat service credentials as sensitive even in test environments.
- Driver attacks are skipped when the necessary foreign/completed or isolated/assigned fixtures are unavailable. The transactional pgTAP suite covers ownership and skipped transitions. On a seeded shared database, five password-reset pgTAP assertions are skipped rather than touching an existing account; fresh CI executes them.
- Historical gitleaks exceptions are limited to two fingerprints for a deterministic refund idempotency-key test fixture, not credentials. The current fixture has a corresponding inline annotation.
- Stripe dashboard delivery and restricted-key permissions, device security, push configuration and realtime eavesdropping still require deployment/device review.
