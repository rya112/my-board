#!/usr/bin/env bash
# Confere o que o APK pede ao Android: sem internet, sem biometria e sem backup na nuvem.
# Com "release", confere também que não é depurável.
#
#   conferir-apk.sh <apk> [release]
set -euo pipefail

apk="$1"
tipo="${2:-}"
aapt2="$(find "$ANDROID_HOME/build-tools" -maxdepth 2 -name aapt2 | sort -V | tail -1)"
permissoes="$("$aapt2" dump permissions "$apk")"
echo "$permissoes"
if grep -qE 'android.permission.(INTERNET|USE_BIOMETRIC|USE_FINGERPRINT)' <<<"$permissoes"; then
  echo "o APK pede permissão que não deveria"
  exit 1
fi
manifesto="$("$aapt2" dump xmltree --file AndroidManifest.xml "$apk")"
if ! grep -q '=false' <<<"$(grep -A1 'allowBackup' <<<"$manifesto")"; then
  echo "o APK permite o backup automático do Android"
  exit 1
fi
if [ "$tipo" = release ] && grep -q '=true' <<<"$(grep -A1 'debuggable' <<<"$manifesto" || true)"; then
  echo "o APK de release está depurável"
  exit 1
fi
