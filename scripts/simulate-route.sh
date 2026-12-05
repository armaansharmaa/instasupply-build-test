#!/bin/sh
# Usage: scripts/simulate-route.sh [ios|android] (defaults to ios; Android needs a running emulator).
set -eu
case "${1:-ios}" in
  ios)
    xcrun simctl location booted start --speed=12 \
      43.6375,-79.4195 43.6400,-79.4145 43.6420,-79.4100 \
      43.6440,-79.4040 43.6460,-79.3970 43.6475,-79.3900 43.6487,-79.3817
    ;;
  android)
    # Interpolate roughly 36 m per fix to match 12 m/s at three-second intervals.
    printf '%s\n' \
      '43.6375 -79.4195' '43.6400 -79.4145' '43.6420 -79.4100' \
      '43.6440 -79.4040' '43.6460 -79.3970' '43.6475 -79.3900' \
      '43.6487 -79.3817' | awk '
      NR == 1 { lat = $1; lng = $2; print lat, lng; next }
      {
        dy = ($1 - lat) * 111200; dx = ($2 - lng) * 80500;
        steps = int(sqrt(dx * dx + dy * dy) / 36) + 1;
        for (i = 1; i <= steps; i++)
          printf "%.7f %.7f\n", lat + ($1 - lat) * i / steps, lng + ($2 - lng) * i / steps;
        lat = $1; lng = $2;
      }' | while read -r lat lng; do
      adb -e emu geo fix "$lng" "$lat"
      sleep 3
    done
    ;;
  *) echo 'Usage: scripts/simulate-route.sh [ios|android]' >&2; exit 1 ;;
esac
