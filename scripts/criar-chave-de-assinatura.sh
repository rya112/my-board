#!/usr/bin/env bash
# Cria a chave de assinatura das versões publicadas do My Board (#40). Roda uma vez só.
#
#   bash scripts/criar-chave-de-assinatura.sh [arquivo .p12]
#
# - A chave fica FORA do repositório (padrão: ~/my-board-release.p12) e nunca é sobrescrita.
# - O keytool roda num contêiner do JDK (imagem fixada por digest); não precisa de Java.
# - A senha é lida sem eco e passa ao keytool por variável de ambiente, não pela linha de
#   comando.
# - Grava a impressão digital (pública) do certificado em .github/certificado-release.sha256;
#   o workflow de release recusa assinar com outra chave.
# - No fim, pode cadastrar a chave e a senha como segredos do ambiente "release" (gh CLI).
#
# Guarde o .p12 e a senha no seu gerenciador de senhas: sem eles, não há como publicar uma
# atualização que o Android aceite por cima da versão instalada.
set -euo pipefail

IMAGEM='eclipse-temurin@sha256:e96f80a2a47215f3bab2927bbdae032cbd0bee7a402a5efd0a6b55e8dc55771a' # 21-jdk
raiz="$(cd "$(dirname "$0")/.." && pwd)"
destino="${1:-$HOME/my-board-release.p12}"
pasta="$(cd "$(dirname "$destino")" && pwd)"
nome="$(basename "$destino")"

case "$pasta/" in
  "$raiz"/*) echo "A chave não pode ficar dentro do repositório ($raiz)."; exit 1 ;;
esac
if [ -e "$pasta/$nome" ]; then
  echo "Já existe $pasta/$nome. Uma chave de assinatura não se troca: nada foi feito."
  exit 1
fi
command -v docker >/dev/null || { echo "Precisa do Docker rodando."; exit 1; }

read -rsp 'Senha da chave (pelo menos 16 caracteres): ' senha; echo
read -rsp 'A mesma senha de novo: ' repetida; echo
[ "$senha" = "$repetida" ] || { echo "As senhas não são iguais."; exit 1; }
[ "${#senha}" -ge 16 ] || { echo "Use pelo menos 16 caracteres."; exit 1; }

# No Git Bash do Windows, caminhos para o Docker sem conversão.
montagem="$pasta"
if command -v cygpath >/dev/null; then montagem="$(cygpath -w "$pasta")"; fi
keytool() {
  MSYS_NO_PATHCONV=1 SENHA="$senha" docker run --rm -e SENHA -v "$montagem:/chave" "$IMAGEM" keytool "$@"
}

keytool -genkeypair -keystore "/chave/$nome" -storetype PKCS12 -storepass:env SENHA \
  -alias myboard -keyalg RSA -keysize 4096 -validity 10000 \
  -dname 'CN=My Board, O=Projeto independente, C=BR'

digital="$(keytool -list -v -keystore "/chave/$nome" -storetype PKCS12 -storepass:env SENHA -alias myboard |
  sed -n 's/^[[:space:]]*SHA256: //p' | tr -d ':\r' | tr 'A-F' 'a-f')"
[ "${#digital}" -eq 64 ] || { echo "Não consegui ler a impressão digital do certificado."; exit 1; }
echo "$digital" > "$raiz/.github/certificado-release.sha256"

echo
echo "Chave criada: $pasta/$nome"
echo "Impressão digital SHA-256 do certificado: $digital"
echo "Gravada em .github/certificado-release.sha256 (faça commit desse arquivo)."
echo
echo "Agora guarde no gerenciador de senhas: o arquivo $nome e a senha."
echo

read -rp 'Cadastrar a chave e a senha como segredos do ambiente "release" no GitHub agora? [s/N] ' resposta
if [ "$resposta" = s ] || [ "$resposta" = S ]; then
  base64 -w0 "$pasta/$nome" | gh secret set MYBOARD_KEYSTORE_B64 --env release
  printf '%s' "$senha" | gh secret set MYBOARD_KEYSTORE_SENHA --env release
  echo "Segredos cadastrados no ambiente release."
else
  echo "Depois, rode:"
  echo "  base64 -w0 '$pasta/$nome' | gh secret set MYBOARD_KEYSTORE_B64 --env release"
  echo "  gh secret set MYBOARD_KEYSTORE_SENHA --env release   (pede a senha)"
fi
