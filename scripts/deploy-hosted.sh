#!/usr/bin/env bash
# Deploys the backend to the linked hosted Supabase project.
#
#   scripts/deploy-hosted.sh [path/to/env-file]     (default: supabase/functions/.env.hosted)
#
# The env file is git-ignored and must contain:
#   STRIPE_SECRET_KEY          restricted rk_test_ key (PaymentIntents + Refunds write, Charges + Events read)
#   STRIPE_WEBHOOK_SECRET      whsec_ from the Stripe dashboard endpoint pointing at /functions/v1/stripe-webhook
#   INTERNAL_FUNCTION_SECRET   random, e.g. `openssl rand -hex 32` (shared by pg_net/pg_cron and the functions)
#   EXPO_ACCESS_TOKEN          optional, only if Expo enhanced push security is on
#
# Safe to re-run: migrations already applied are skipped, functions are redeployed,
# secrets are overwritten, and the Vault entries are upserted.
set -euo pipefail

env_file="${1:-supabase/functions/.env.hosted}"
[[ -f "$env_file" ]] || { echo "Missing $env_file (see the header of this script)" >&2; exit 1; }

for name in STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET INTERNAL_FUNCTION_SECRET; do
  grep -Eq "^${name}=.+" "$env_file" || { echo "$name is not set in $env_file" >&2; exit 1; }
done
grep -Eq '^STRIPE_SECRET_KEY=(rk|sk)_test_' "$env_file" || {
  echo "STRIPE_SECRET_KEY must be a test-mode key" >&2
  exit 1
}

ref="$(cat supabase/.temp/project-ref 2>/dev/null || true)"
[[ -n "$ref" ]] || { echo "Not linked. Run: supabase link --project-ref <ref>" >&2; exit 1; }
project_url="https://${ref}.supabase.co"
internal_secret="$(grep -E '^INTERNAL_FUNCTION_SECRET=' "$env_file" | cut -d= -f2-)"

echo "==> Applying migrations and seed (products, depot) to ${ref}"
supabase db push --remote --include-seed --yes

echo "==> Deploying Edge Functions"
supabase functions deploy --remote --use-api --import-map supabase/functions/deno.json --yes

echo "==> Setting function secrets"
supabase secrets set --remote --env-file "$env_file" --yes

echo "==> Storing the project URL and internal secret in Vault (used by pg_net and pg_cron)"
# Values are passed as dollar-quoted literals; neither contains '$vault$'.
supabase db query --remote --yes "
  select vault.update_secret(id, \$vault\$${project_url}\$vault\$) from vault.secrets where name = 'project_url';
  select vault.create_secret(\$vault\$${project_url}\$vault\$, 'project_url')
    where not exists (select 1 from vault.secrets where name = 'project_url');
  select vault.update_secret(id, \$vault\$${internal_secret}\$vault\$) from vault.secrets where name = 'internal_function_secret';
  select vault.create_secret(\$vault\$${internal_secret}\$vault\$, 'internal_function_secret')
    where not exists (select 1 from vault.secrets where name = 'internal_function_secret');
" >/dev/null

echo "==> Done. Next: deno run -A scripts/seed-users.ts --remote, then scripts/attack-smoke.sh --remote"
