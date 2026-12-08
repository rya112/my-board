# Operação

Como subir, atualizar, fazer backup e restaurar o My Board no servidor de casa.

## Subir

```bash
cp .env.example .env          # preencha POSTGRES_PASSWORD (openssl rand -hex 24)
docker compose up -d --build  # Postgres, migrações e app
docker compose ps             # app e postgres "healthy"; migrate "Exited (0)"
```

O app fica em `http://127.0.0.1:8090` no próprio servidor. Para usar nos seus aparelhos, coloque `TS_AUTHKEY` no `.env` e rode `docker compose --profile tailscale up -d`: o endereço passa a ser `https://my-board.<sua-tailnet>.ts.net`, só dentro da tailnet.

O Postgres não publica porta. Para consultar o banco: `docker compose exec postgres psql -U myboard -d myboard`.

## Atualizar

```bash
./scripts/backup.sh           # sempre antes
git pull
docker compose up -d --build  # o serviço migrate aplica as migrações novas antes de o app subir
```

## Backup

`./scripts/backup.sh` grava `backups/myboard-diaN.dump` (N = dia da semana, de 1 a 7), então ficam sempre os 7 últimos. O arquivo é conferido antes de substituir o anterior.

Agende no servidor com `crontab -e`:

```
30 2 * * * cd ~/my-board && ./scripts/backup.sh >> backups/backup.log 2>&1
```

A pasta `backups/` fica no mesmo disco. O backup diário da VM (Proxmox) para fora do mini PC é o que protege contra a perda do disco. Para mandar direto para outro lugar: `BACKUP_DIR=/mnt/nas/my-board ./scripts/backup.sh`.

## Restaurar

```bash
./scripts/restaurar.sh backups/myboard-dia3.dump
```

O script para o app, substitui todos os dados pelo backup numa única transação (se falhar, nada muda) e sobe o app de novo.

**Teste de restauração (a cada trimestre):** restaure o backup mais recente numa cópia do projeto em outra pasta ou VM e confira se as tarefas e o XP estão lá. O CI faz um teste equivalente a cada PR (job `docker compose + backup + image scan`).

## Datas e fuso

Instantes (criação, conclusão, XP) são gravados em UTC; dias de calendário (prazo, ocorrência) são datas sem hora, no fuso do usuário. A conversão para America/Sao_Paulo acontece só na exibição.
