#!/usr/bin/env bash
# Assina um APK de release com apksigner (v2 e v3) e imprime o SHA-256 do certificado.
#
#   assinar-apk.sh <apk sem assinatura> <keystore .p12> <apk assinado>
#
# A senha vem da variável MYBOARD_KEYSTORE_SENHA (nunca na linha de comando, que aparece em
# listas de processos). O alias é "myboard". Usado pelo CI (chave descartável) e pelo
# workflow de release (a chave de verdade, do ambiente protegido).
set -euo pipefail

entrada="$1"
keystore="$2"
saida="$3"
: "${MYBOARD_KEYSTORE_SENHA:?defina MYBOARD_KEYSTORE_SENHA}"

ferramentas="$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)"
alinhado="$(mktemp --suffix=.apk)"
trap 'rm -f "$alinhado"' EXIT

"$ferramentas/zipalign" -p -f 4 "$entrada" "$alinhado"
"$ferramentas/apksigner" sign \
  --ks "$keystore" --ks-type PKCS12 --ks-key-alias myboard \
  --ks-pass env:MYBOARD_KEYSTORE_SENHA --key-pass env:MYBOARD_KEYSTORE_SENHA \
  --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true \
  --out "$saida" "$alinhado"
# Imprime a impressão digital SHA-256 do certificado; o formato da linha muda entre versões
# do apksigner ("Signer #1 certificate ...", "V3.0 Signer: certificate ...").
certificados="$("$ferramentas/apksigner" verify --print-certs "$saida")"
digital="$(sed -nE 's/^.*Signer[^:]*:? certificate SHA-256 digest: //p' <<<"$certificados" | sort -u)"
if ! [[ "$digital" =~ ^[0-9a-f]{64}$ ]]; then
  echo "Não consegui ler um único certificado do APK assinado:" >&2
  echo "$certificados" >&2
  exit 1
fi
echo "$digital"
