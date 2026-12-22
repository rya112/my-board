#!/usr/bin/env bash
# Creates a fixed debug key for the PR APKs and registers it as a repository secret
# (MYBOARD_DEBUG_KEYSTORE_B64). Runs only once.
#
#   bash scripts/create-debug-key.sh
#
# Without it, every CI run generates a new debug key, and Android refuses to install one PR's
# APK over the previous one ("conflicts with an existing package").
#
# It is a debug key: the password is Android's default ("android") and it does not sign the
# published versions (those use scripts/create-signing-key.sh). Even so it lives in a secret,
# not in the repository: whoever had the key could build an APK that Android would accept over
# the installed test app, with access to its data.
# The file is created in a temporary folder and deleted at the end.
set -euo pipefail

IMAGE='eclipse-temurin@sha256:e96f80a2a47215f3bab2927bbdae032cbd0bee7a402a5efd0a6b55e8dc55771a' # 21-jdk
command -v docker >/dev/null || { echo "Docker must be running."; exit 1; }
command -v gh >/dev/null || { echo "gh (GitHub CLI) must be installed and logged in."; exit 1; }

folder="$(mktemp -d)"
trap 'rm -rf "$folder"' EXIT
mount="$folder"
if command -v cygpath >/dev/null; then mount="$(cygpath -w "$folder")"; fi

MSYS_NO_PATHCONV=1 docker run --rm -v "$mount:/key" "$IMAGE" keytool -genkeypair \
  -keystore /key/debug.keystore -storetype PKCS12 -storepass android -keypass android \
  -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
  -dname 'CN=Android Debug, O=Android, C=US'

base64 -w0 "$folder/debug.keystore" | gh secret set MYBOARD_DEBUG_KEYSTORE_B64
echo "Secret MYBOARD_DEBUG_KEYSTORE_B64 registered. The next PR APKs install over the previous one."
