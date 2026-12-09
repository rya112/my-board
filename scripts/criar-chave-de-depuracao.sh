#!/usr/bin/env bash
# Cria uma chave de depuração fixa para o APK dos PRs e a cadastra como segredo do
# repositório (MYBOARD_DEBUG_KEYSTORE_B64). Roda uma vez só.
#
#   bash scripts/criar-chave-de-depuracao.sh
#
# Sem ela, cada execução do CI gera uma chave de depuração nova, e o Android recusa instalar
# o APK de um PR por cima do anterior ("conflito com o pacote existente").
#
# É uma chave de depuração: a senha é a padrão do Android ("android") e ela não assina as
# versões publicadas (essas usam scripts/criar-chave-de-assinatura.sh). Mesmo assim fica num
# segredo, e não no repositório: quem tivesse a chave poderia fazer um APK que o Android
# aceitaria por cima do app de teste instalado, com acesso aos dados dele.
# O arquivo é criado numa pasta temporária e apagado no fim.
set -euo pipefail

IMAGEM='eclipse-temurin@sha256:e96f80a2a47215f3bab2927bbdae032cbd0bee7a402a5efd0a6b55e8dc55771a' # 21-jdk
command -v docker >/dev/null || { echo "Precisa do Docker rodando."; exit 1; }
command -v gh >/dev/null || { echo "Precisa do gh (GitHub CLI) com login."; exit 1; }

pasta="$(mktemp -d)"
trap 'rm -rf "$pasta"' EXIT
montagem="$pasta"
if command -v cygpath >/dev/null; then montagem="$(cygpath -w "$pasta")"; fi

MSYS_NO_PATHCONV=1 docker run --rm -v "$montagem:/chave" "$IMAGEM" keytool -genkeypair \
  -keystore /chave/debug.keystore -storetype PKCS12 -storepass android -keypass android \
  -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
  -dname 'CN=Android Debug, O=Android, C=US'

base64 -w0 "$pasta/debug.keystore" | gh secret set MYBOARD_DEBUG_KEYSTORE_B64
echo "Segredo MYBOARD_DEBUG_KEYSTORE_B64 cadastrado. Os próximos APKs de PR atualizam por cima do anterior."
