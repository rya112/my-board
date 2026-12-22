#!/usr/bin/env bash
# Creates the signing key for My Board's published versions (#40). Runs only once.
#
#   bash scripts/create-signing-key.sh [.p12 file]
#
# - The key stays OUTSIDE the repository (default: ~/my-board-release.p12) and is never
#   overwritten.
# - keytool runs in a JDK container (image pinned by digest); Java is not needed.
# - The password is read without echo and reaches keytool through an environment variable, not
#   the command line.
# - Writes the certificate's (public) fingerprint to .github/release-certificate.sha256; the
#   release workflow refuses to sign with another key.
# - At the end, it can register the key and the password as secrets of the "release"
#   environment (gh CLI). The password secret keeps its original name, MYBOARD_KEYSTORE_SENHA.
#
# Keep the .p12 and the password in your password manager: without them, there is no way to
# publish an update that Android accepts over the installed version.
set -euo pipefail

IMAGE='eclipse-temurin@sha256:e96f80a2a47215f3bab2927bbdae032cbd0bee7a402a5efd0a6b55e8dc55771a' # 21-jdk
root="$(cd "$(dirname "$0")/.." && pwd)"
target="${1:-$HOME/my-board-release.p12}"
folder="$(cd "$(dirname "$target")" && pwd)"
name="$(basename "$target")"

case "$folder/" in
  "$root"/*) echo "The key cannot live inside the repository ($root)."; exit 1 ;;
esac
if [ -e "$folder/$name" ]; then
  echo "$folder/$name already exists. A signing key is never replaced: nothing was done."
  exit 1
fi
command -v docker >/dev/null || { echo "Docker must be running."; exit 1; }

read -rsp 'Key password (at least 16 characters): ' password; echo
read -rsp 'The same password again: ' repeated; echo
[ "$password" = "$repeated" ] || { echo "The passwords do not match."; exit 1; }
[ "${#password}" -ge 16 ] || { echo "Use at least 16 characters."; exit 1; }

# On Windows Git Bash, paths for Docker without conversion.
mount="$folder"
if command -v cygpath >/dev/null; then mount="$(cygpath -w "$folder")"; fi
keytool() {
  MSYS_NO_PATHCONV=1 PASSWORD="$password" docker run --rm -e PASSWORD -v "$mount:/key" "$IMAGE" keytool "$@"
}

keytool -genkeypair -keystore "/key/$name" -storetype PKCS12 -storepass:env PASSWORD \
  -alias myboard -keyalg RSA -keysize 4096 -validity 10000 \
  -dname 'CN=My Board, O=Projeto independente, C=BR'

fingerprint="$(keytool -list -v -keystore "/key/$name" -storetype PKCS12 -storepass:env PASSWORD -alias myboard |
  sed -n 's/^[[:space:]]*SHA256: //p' | tr -d ':\r' | tr 'A-F' 'a-f')"
[ "${#fingerprint}" -eq 64 ] || { echo "Could not read the certificate's fingerprint."; exit 1; }
echo "$fingerprint" > "$root/.github/release-certificate.sha256"

echo
echo "Key created: $folder/$name"
echo "Certificate SHA-256 fingerprint: $fingerprint"
echo "Written to .github/release-certificate.sha256 (commit that file)."
echo
echo "Now store in your password manager: the file $name and the password."
echo

read -rp 'Register the key and the password as secrets of the "release" environment on GitHub now? [y/N] ' answer
if [ "$answer" = y ] || [ "$answer" = Y ]; then
  base64 -w0 "$folder/$name" | gh secret set MYBOARD_KEYSTORE_B64 --env release
  printf '%s' "$password" | gh secret set MYBOARD_KEYSTORE_SENHA --env release
  echo "Secrets registered in the release environment."
else
  echo "Later, run:"
  echo "  base64 -w0 '$folder/$name' | gh secret set MYBOARD_KEYSTORE_B64 --env release"
  echo "  gh secret set MYBOARD_KEYSTORE_SENHA --env release   (asks for the password)"
fi
