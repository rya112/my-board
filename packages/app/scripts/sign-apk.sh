#!/usr/bin/env bash
# Signs a release APK with apksigner (v2 and v3) and prints the certificate's SHA-256.
#
#   sign-apk.sh <unsigned apk> <.p12 keystore> <signed apk>
#
# The password comes from the MYBOARD_KEYSTORE_PASSWORD variable (never from the command line,
# which shows up in process lists). The alias is "myboard". Used by CI (throwaway key) and by
# the release workflow (the real key, from the protected environment).
set -euo pipefail

input="$1"
keystore="$2"
output="$3"
: "${MYBOARD_KEYSTORE_PASSWORD:?set MYBOARD_KEYSTORE_PASSWORD}"

tools="$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)"
aligned="$(mktemp --suffix=.apk)"
trap 'rm -f "$aligned"' EXIT

"$tools/zipalign" -p -f 4 "$input" "$aligned"
"$tools/apksigner" sign \
  --ks "$keystore" --ks-type PKCS12 --ks-key-alias myboard \
  --ks-pass env:MYBOARD_KEYSTORE_PASSWORD --key-pass env:MYBOARD_KEYSTORE_PASSWORD \
  --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true \
  --out "$output" "$aligned"
# Prints the certificate's SHA-256 fingerprint; the line format changes between apksigner
# versions ("Signer #1 certificate ...", "V3.0 Signer: certificate ...").
certificates="$("$tools/apksigner" verify --print-certs "$output")"
fingerprint="$(sed -nE 's/^.*Signer[^:]*:? certificate SHA-256 digest: //p' <<<"$certificates" | sort -u)"
if ! [[ "$fingerprint" =~ ^[0-9a-f]{64}$ ]]; then
  echo "Could not read a single certificate from the signed APK:" >&2
  echo "$certificates" >&2
  exit 1
fi
echo "$fingerprint"
