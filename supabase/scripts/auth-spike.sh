#!/usr/bin/env bash
set -euo pipefail

# This deliberately targets only the local CLI stack, never a linked project.
cd "$(dirname "$0")/../.."
command -v curl >/dev/null && command -v jq >/dev/null && command -v python3 >/dev/null && command -v psql >/dev/null
status=$(supabase status -o json)
key=$(printf '%s' "$status" | jq -er '.ANON_KEY')
url=http://127.0.0.1:54321/auth/v1
db=postgresql://postgres:postgres@127.0.0.1:54322/postgres
email=auth-spike@instasupply.example.com
password='TestPassw0rd!'
phone=15555550101
marker=instasupply-auth-spike

# Only remove accounts created by this script, including an interrupted previous run.
cleanup() {
  psql "$db" -X -q -v ON_ERROR_STOP=1 -c "delete from auth.users where email = '$email' and raw_user_meta_data->>'auth_spike' = '$marker'" >/dev/null
}
cleanup
trap cleanup EXIT

request() {
  local label=$1 method=$2 path=$3 data=$4 bearer=${5:-$key} response
  response=$(curl --silent --show-error --request "$method" "$url$path" \
    --header "apikey: $key" --header "Authorization: Bearer $bearer" \
    --header 'Content-Type: application/json' --data "$data" --write-out $'\n%{http_code}')
  http=${response##*$'\n'}
  body=${response%$'\n'*}
  printf '\n%s HTTP %s\n' "$label" "$http"
  if [[ -z $body ]]; then echo '(empty body)'; return; fi
  printf '%s\n' "$body" | jq -c 'walk(if type == "object" then with_entries(if (.key | test("(^|_)(access_token|refresh_token|provider_token|provider_refresh_token|token_hash|confirmation_token|recovery_token|reauthentication_token)$"; "i")) then .value = "[REDACTED]" else . end) else . end)'
}
expect_status() {
  if [[ $http != "$1" ]]; then echo "Expected HTTP $1, got $http" >&2; exit 1; fi
}
expect_failure() {
  if [[ $http -lt 400 || $http -ge 500 ]]; then echo "Expected a clean 4xx response, got HTTP $http" >&2; exit 1; fi
}
expect_blocked() {
  if [[ $http -lt 400 ]]; then
    echo "Credential change was not blocked (HTTP $http)" >&2
    spike_status=1
  elif [[ $http -ge 500 ]]; then
    # Auth reports trigger-raised DB errors as 500. Still blocked; the "user unchanged" check below proves it.
    echo "Blocked (Auth surfaces trigger errors as HTTP $http)"
  fi
}
claims() {
  printf '%s' "$1" | python3 -c 'import base64,json,sys; p=sys.stdin.read().split(".")[1]; c=json.loads(base64.urlsafe_b64decode(p+"="*(-len(p)%4))); print(json.dumps({"amr":c.get("amr"),"session_id_present":bool(c.get("session_id"))}))'
}
session_id() {
  printf '%s' "$1" | python3 -c 'import base64,json,sys; p=sys.stdin.read().split(".")[1]; print(json.loads(base64.urlsafe_b64decode(p+"="*(-len(p)%4)))["session_id"])'
}
assert_session_deleted() {
  local otp_id=$1 a_id=$2
  printf '%s\n' "select not exists (select 1 from auth.sessions where id = :'otp_id'::uuid) and exists (select 1 from auth.sessions where id = :'a_id'::uuid)" | \
    psql "$db" -X -qAt -v ON_ERROR_STOP=1 -v otp_id="$otp_id" -v a_id="$a_id" | grep -qx t
}
spike_status=0
# CLI 3.5.0 ignores sms.otp_expiry locally (the hosted project's dashboard setting is what counts), so only warn.
if ! docker inspect supabase_auth_InstaSupply --format '{{range .Config.Env}}{{println .}}{{end}}' | grep -qx 'GOTRUE_SMS_OTP_EXP=300'; then
  echo 'Warning: local Auth is not using the 300-second SMS OTP expiry' >&2
fi

request 'a signup' POST /signup "$(jq -nc --arg email "$email" --arg password "$password" --arg marker "$marker" '{email:$email,password:$password,data:{auth_spike:$marker}}')"
expect_status 200
a=$(printf '%s' "$body" | jq -er '.access_token')
aclaims=$(claims "$a")
printf 'a claims %s\n' "$aclaims"
printf '%s' "$aclaims" | jq -e '.session_id_present and any(.amr[]; .method == "password")' >/dev/null

request 'b request enrollment OTP' PUT /user "$(jq -nc --arg phone "$phone" '{phone:$phone}')" "$a"
expect_status 200
printf '%s' "$body" | jq -e --arg phone "$phone" '.new_phone == $phone and .phone_confirmed_at == null' >/dev/null
request 'c verify enrollment OTP' POST /verify "$(jq -nc --arg phone "$phone" '{type:"phone_change",phone:$phone,token:"123456"}')" "$a"
expect_status 200
verify_token=$(printf '%s' "$body" | jq -r '.access_token // empty')
if [[ -n $verify_token ]]; then
  printf 'c returned session claims %s\n' "$(claims "$verify_token")"
  [[ $(session_id "$a") != "$(session_id "$verify_token")" ]] || { echo 'Enrollment returned session A; cannot safely revoke it' >&2; exit 1; }
  echo 'c OTP session is distinct from session A'
  request 'c revoke OTP session' POST '/logout?scope=local' '{}' "$verify_token"
  expect_status 204
  assert_session_deleted "$(session_id "$verify_token")" "$(session_id "$a")"
else
  echo 'c returned no session'
fi
request 'c get enrolled user' GET /user '' "$a"
expect_status 200
printf '%s' "$body" | jq -e --arg phone "$phone" '.phone == $phone and .phone_confirmed_at != null' >/dev/null

request 'd password sign-in' POST '/token?grant_type=password' "$(jq -nc --arg email "$email" --arg password "$password" '{email:$email,password:$password}')"
expect_status 200
refresh=$(printf '%s' "$body" | jq -er '.refresh_token')
printf 'd password claims %s\n' "$(claims "$(printf '%s' "$body" | jq -er '.access_token')")"
request 'd refresh' POST '/token?grant_type=refresh_token' "$(jq -nc --arg token "$refresh" '{refresh_token:$token}')"
expect_status 200

sleep 6
request 'e request login OTP' POST /otp "$(jq -nc --arg phone "$phone" '{phone:$phone,create_user:false}')"
expect_status 200
request 'e verify login OTP' POST /verify "$(jq -nc --arg phone "$phone" '{type:"sms",phone:$phone,token:"123456"}')"
expect_status 200
sms_token=$(printf '%s' "$body" | jq -er '.access_token')
sms_claims=$(claims "$sms_token")
printf 'e SMS session claims %s\n' "$sms_claims"
printf '%s' "$sms_claims" | jq -e '.session_id_present and any(.amr[]; .method == "otp")' >/dev/null
[[ $(session_id "$a") != "$(session_id "$sms_token")" ]] || { echo 'SMS verification returned session A; cannot safely revoke it' >&2; exit 1; }
request 'e revoke OTP session' POST '/logout?scope=local' '{}' "$sms_token"
expect_status 204
assert_session_deleted "$(session_id "$sms_token")" "$(session_id "$a")"

request 'f attack phone' PUT /user '{"phone":"15555550102"}' "$a"
expect_blocked
request 'f attack password' PUT /user '{"password":"NewPassw0rd!"}' "$a"
expect_blocked
request 'f attack email' PUT /user '{"email":"x@example.com"}' "$a"
expect_blocked
request 'f check user unchanged' GET /user '' "$a"
expect_status 200
printf '%s' "$body" | jq -e --arg email "$email" --arg phone "$phone" '.email == $email and .phone == $phone and (.new_phone // "") == "" and (.new_email // "") == ""' >/dev/null
request 'f check original password' POST '/token?grant_type=password' "$(jq -nc --arg email "$email" --arg password "$password" '{email:$email,password:$password}')"
expect_status 200

sleep 6
request 'g request fresh login OTP' POST /otp "$(jq -nc --arg phone "$phone" '{phone:$phone,create_user:false}')"
expect_status 200
request 'g wrong OTP' POST /verify "$(jq -nc --arg phone "$phone" '{type:"sms",phone:$phone,token:"000000"}')"
expect_failure
printf '\nAuth spike complete (exit status %s).\n' "$spike_status"
exit "$spike_status"
