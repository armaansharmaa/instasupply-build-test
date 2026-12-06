#!/usr/bin/env bash
# Drives a real Android phone's GPS along the Toronto demo route, from the depot to 100 King St W,
# using Android's built-in test location provider. The app, background task and uploads stay
# real; only the GPS readings are simulated. Useful when you aren't in Toronto.
#
#   scripts/mock-route-device.sh [adb-serial]       (default: the only USB device)
#
# Pick up a delivery in the app first, then run this; lock the phone if you like.
# The test providers are always removed on exit, including Ctrl-C.
set -euo pipefail

adb_bin="${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb"
serial="${1:-$("$adb_bin" devices | awk '$2 == "device" && $1 !~ /^emulator-/ {print $1; exit}')}"
[[ -n "$serial" ]] || { echo "No USB device found" >&2; exit 1; }
adb() { "$adb_bin" -s "$serial" "$@"; }

cleanup() {
  for provider in fused gps; do
    adb shell cmd location providers remove-test-provider "$provider" >/dev/null 2>&1 || true
  done
  adb shell appops set com.android.shell android:mock_location deny >/dev/null 2>&1 || true
  echo "Test location providers removed"
}
trap cleanup EXIT

adb shell appops set com.android.shell android:mock_location allow
for provider in fused gps; do
  adb shell cmd location providers add-test-provider "$provider"
  adb shell cmd location providers set-test-provider-enabled "$provider" true
done

# Depot (Liberty Village) -> King St W along Front/King, like scripts/simulate-route.sh.
waypoints=(
  "43.6375,-79.4195" "43.6382,-79.4172" "43.6390,-79.4148" "43.6398,-79.4120"
  "43.6407,-79.4093" "43.6416,-79.4066" "43.6425,-79.4040" "43.6434,-79.4012"
  "43.6443,-79.3985" "43.6452,-79.3958" "43.6461,-79.3930" "43.6470,-79.3902"
  "43.6478,-79.3873" "43.6484,-79.3845" "43.6487,-79.3817"
)
steps_between=4   # ~3 s apart: 4 steps per leg is roughly a 3-minute drive

previous=""
for point in "${waypoints[@]}"; do
  if [[ -n "$previous" ]]; then
    IFS=, read -r lat1 lng1 <<<"$previous"
    IFS=, read -r lat2 lng2 <<<"$point"
    for ((step = 1; step <= steps_between; step++)); do
      lat=$(awk -v a="$lat1" -v b="$lat2" -v s="$step" -v n="$steps_between" 'BEGIN { printf "%.6f", a + (b - a) * s / n }')
      lng=$(awk -v a="$lng1" -v b="$lng2" -v s="$step" -v n="$steps_between" 'BEGIN { printf "%.6f", a + (b - a) * s / n }')
      for provider in fused gps; do
        adb shell cmd location providers set-test-provider-location "$provider" --location "$lat,$lng" --accuracy 5
      done
      echo "→ $lat,$lng"
      sleep 3
    done
  fi
  previous="$point"
done
echo "Reached the drop-off. Slide to confirm delivery in the app."
