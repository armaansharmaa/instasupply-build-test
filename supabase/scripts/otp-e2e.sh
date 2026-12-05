#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
status=$(supabase status -o json)
key=$(printf '%s' "$status" | jq -er '.ANON_KEY')
base=$(printf '%s' "$status" | jq -er '.API_URL')
db=postgresql://postgres:postgres@127.0.0.1:54322/postgres
email=otp-e2e@instasupply.example.com
password='E2e-Password-497824!'
phone=15555550301
marker=instasupply-otp-e2e
cleanup() { psql "$db" -X -q -v ON_ERROR_STOP=1 -c "delete from auth.users where email = '$email' and raw_user_meta_data->>'otp_e2e' = '$marker'" >/dev/null; }
cleanup
trap cleanup EXIT
request() {
  local method=$1 path=$2 data=$3 bearer=${4:-$key} response
  response=$(curl -sS -X "$method" "$base$path" -H "apikey: $key" -H "Authorization: Bearer $bearer" -H 'Content-Type: application/json' --data "$data" -w $'\n%{http_code}')
  http=${response##*$'\n'}; body=${response%$'\n'*}
}
expect() { if [[ $http != "$1" ]]; then echo "FAIL $2: HTTP $http, expected $1" >&2; exit 1; fi; }
check() { if ! printf '%s' "$body" | jq -e "$1" >/dev/null; then echo "FAIL $2" >&2; exit 1; fi; }
report() { printf '| %s | PASS |\n' "$1"; }
printf '| Scenario | Result |\n|---|---|\n'
request POST /auth/v1/signup "$(jq -nc --arg email "$email" --arg password "$password" --arg marker "$marker" '{email:$email,password:$password,data:{otp_e2e:$marker}}')"
expect 200 signup
a=$(printf '%s' "$body" | jq -er '.access_token')
request POST /rest/v1/rpc/session_status '{}' "$a"; expect 200 status; check '.verified == false' status
request GET '/rest/v1/products?select=id' '' "$a"; expect 200 products; check 'length == 0' products
report 'Unverified signup cannot read products'
request POST /functions/v1/otp-challenge '{"purpose":"enroll","phone":"+15555550301"}' "$a"; expect 200 enrollment
challenge=$(printf '%s' "$body" | jq -er '.challenge_id')
request POST /functions/v1/otp-verify "$(jq -nc --arg id "$challenge" '{challenge_id:$id,code:"111111"}')" "$a"; expect 200 verify; check '.verified == true and .role == "customer"' enrollment
request POST /rest/v1/rpc/session_status '{}' "$a"; expect 200 status; check '.verified == true' status
request GET '/rest/v1/products?select=id' '' "$a"; expect 200 products; check 'length == 8' products
report 'Enrollment verifies session and exposes eight products'
request POST /functions/v1/otp-verify "$(jq -nc --arg id "$challenge" '{challenge_id:$id,code:"111111"}')" "$a"; expect 404 replay
report 'Consumed challenge replay rejected'
request POST '/auth/v1/token?grant_type=password' "$(jq -nc --arg email "$email" --arg password "$password" '{email:$email,password:$password}')"; expect 200 login
b=$(printf '%s' "$body" | jq -er '.access_token')
request POST /rest/v1/rpc/session_status '{}' "$b"; expect 200 status; check '.verified == false' status
sleep 6
request POST /functions/v1/otp-challenge '{"purpose":"login"}' "$b"; expect 200 challenge
challenge=$(printf '%s' "$body" | jq -er '.challenge_id')
request POST /functions/v1/otp-verify "$(jq -nc --arg id "$challenge" '{challenge_id:$id,code:"000000"}')" "$b"; expect 400 wrong; check '.error.code == "invalid_code" and .error.attempts_left == 4' wrong
request POST /functions/v1/otp-verify "$(jq -nc --arg id "$challenge" '{challenge_id:$id,code:"111111"}')" "$b"; expect 200 verify; check '.verified == true' verify
request POST /rest/v1/rpc/session_status '{}' "$b"; expect 200 status; check '.verified == true' status
report 'New password session requires OTP; wrong then right code'
sleep 6
request POST /functions/v1/otp-challenge '{"purpose":"login"}' "$a"; expect 200 challenge
challenge=$(printf '%s' "$body" | jq -er '.challenge_id')
request POST /functions/v1/otp-verify "$(jq -nc --arg id "$challenge" '{challenge_id:$id,code:"111111"}')" "$b"; expect 404 wrong_session; check '.error.code == "challenge_not_found"' wrong_session
report 'Challenge cannot be used from another session'
request POST /functions/v1/otp-challenge '{"purpose":"login"}' "$key"; expect 401 key
report 'Publishable bearer rejected'
sleep 6
request POST /auth/v1/otp "$(jq -nc --arg phone "$phone" '{phone:$phone,create_user:false}')"; expect 200 otp_only
request POST /auth/v1/verify "$(jq -nc --arg phone "$phone" '{type:"sms",phone:$phone,token:"111111"}')"; expect 200 otp_only
otp=$(printf '%s' "$body" | jq -er '.access_token')
request POST /functions/v1/otp-challenge '{"purpose":"login"}' "$otp"; expect 401 otp_only; check '.error.code == "not_password_session"' otp_only
report 'OTP-only session rejected'
request POST '/auth/v1/logout?scope=local' '{}' "$otp"; expect 204 logout
# Read driver password without printing it.
driver_password=$(awk -F '|' '/driver1@instasupply.test/ {gsub(/^ +| +$/, "", $4); print $4}' .test-logins.local.md)
[[ -n $driver_password ]] || { echo 'Missing seeded driver credentials' >&2; exit 1; }
request POST '/auth/v1/token?grant_type=password' "$(jq -nc --arg email 'driver1@instasupply.test' --arg password "$driver_password" '{email:$email,password:$password}')"; expect 200 driver_login
driver=$(printf '%s' "$body" | jq -er '.access_token')
request POST /functions/v1/otp-challenge '{"purpose":"login"}' "$driver"; expect 200 driver_challenge
challenge=$(printf '%s' "$body" | jq -er '.challenge_id')
request POST /functions/v1/otp-verify "$(jq -nc --arg id "$challenge" '{challenge_id:$id,code:"345678"}')" "$driver"; expect 200 driver_verify; check '.verified == true and .role == "driver"' driver_verify
report 'Seeded driver authenticates with driver role'
request POST '/auth/v1/logout?scope=local' '{}' "$driver"; expect 204 driver_logout
request POST /functions/v1/otp-challenge '{"purpose":"login"}' "$driver"; expect 401 revoked_session
report 'Revoked password session rejected'
