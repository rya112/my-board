#!/usr/bin/env bash
# Checks what the APK asks from Android: no writing to the calendar, no biometrics, no cloud
# backup, and internet (only to read the Google tasks) only over HTTPS, with the app's network
# configuration. Also prints the certificate: the SHA-1 goes into the Google Cloud
# registration (docs/google-tasks.md).
# With "release", also checks that it is not debuggable.
#
#   check-apk.sh <apk> [release]
set -euo pipefail

apk="$1"
kind="${2:-}"
aapt2="$(find "$ANDROID_HOME/build-tools" -maxdepth 2 -name aapt2 | sort -V | tail -1)"
permissions="$("$aapt2" dump permissions "$apk")"
echo "$permissions"
if grep -qE 'android.permission.(WRITE_CALENDAR|GET_ACCOUNTS|USE_BIOMETRIC|USE_FINGERPRINT|ACCESS_NETWORK_STATE|ACCESS_WIFI_STATE)' <<<"$permissions"; then
  echo "the APK asks for a permission it should not"
  exit 1
fi
"$(dirname "$aapt2")/apksigner" verify --print-certs "$apk" | grep -E 'SHA-(1|256)'
manifest="$("$aapt2" dump xmltree --file AndroidManifest.xml "$apk")"
if ! grep -q '=false' <<<"$(grep -A1 'allowBackup' <<<"$manifest")"; then
  echo "the APK allows Android's automatic backup"
  exit 1
fi
if ! grep -q 'networkSecurityConfig' <<<"$manifest"; then
  echo "the APK does not use the app's network configuration (HTTPS only)"
  exit 1
fi
if grep -q '=true' <<<"$(grep -A1 'usesCleartextTraffic' <<<"$manifest" || true)"; then
  echo "the APK allows unencrypted traffic"
  exit 1
fi
if [ "$kind" = release ] && grep -q '=true' <<<"$(grep -A1 'debuggable' <<<"$manifest" || true)"; then
  echo "the release APK is debuggable"
  exit 1
fi
