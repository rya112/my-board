#!/usr/bin/env bash
# Restaura um backup do My Board, substituindo os dados atuais (#5).
#   ./scripts/restaurar.sh backups/myboard-dia3.dump
#   ./scripts/restaurar.sh --sim backups/myboard-dia3.dump   # sem pedir confirmação
set -euo pipefail
cd "$(dirname "$0")/.."

confirmado=false
if [ "${1:-}" = "--sim" ]; then confirmado=true; shift; fi
arquivo="${1:?uso: ./scripts/restaurar.sh [--sim] <arquivo.dump>}"
[ -f "$arquivo" ] || { echo "Arquivo não encontrado: $arquivo" >&2; exit 1; }

if [ "$confirmado" != true ]; then
  read -r -p "Isto apaga os dados atuais e restaura $arquivo. Continuar? (digite sim) " resposta
  [ "$resposta" = "sim" ] || { echo "Cancelado."; exit 1; }
fi

docker compose stop app
docker compose exec -T postgres pg_restore -U myboard -d myboard --clean --if-exists --no-owner --single-transaction < "$arquivo"
docker compose start app
echo "Restaurado: $arquivo"
