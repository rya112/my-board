#!/usr/bin/env bash
# Backup do banco do My Board (#5): um arquivo por dia da semana, então ficam os 7 últimos.
#   ./scripts/backup.sh                  # grava em ./backups
#   BACKUP_DIR=/mnt/nas ./scripts/backup.sh
# Formato custom do pg_dump (já comprimido); restaure com ./scripts/restaurar.sh <arquivo>.
set -euo pipefail
cd "$(dirname "$0")/.."

destino="${BACKUP_DIR:-./backups}"
mkdir -p "$destino"
arquivo="$destino/myboard-dia$(date +%u).dump"
temporario="$arquivo.parcial"

# pg_dump roda dentro do contêiner do Postgres: mesma versão do servidor, nada a instalar no host.
docker compose exec -T postgres pg_dump -U myboard -d myboard --format=custom --compress=9 > "$temporario"

# Confere se o arquivo é legível antes de substituir o backup anterior.
docker compose exec -T postgres pg_restore --list < "$temporario" > /dev/null
mv "$temporario" "$arquivo"
echo "Backup gravado: $arquivo ($(du -h "$arquivo" | cut -f1))"
