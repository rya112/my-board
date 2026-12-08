# My Board

Painel pessoal da vida: tarefas, rotina e Google Agenda num Mini App do Telegram, com gamificação configurável. Roda em casa, no seu servidor.

> **Em construção.** A documentação completa chega com #2. O plano está nas [issues](https://github.com/rya112/my-board/issues) e nos [milestones](https://github.com/rya112/my-board/milestones).

## Estrutura

```
packages/core        domínio puro: tarefas, rotinas, regras de XP (sem I/O)
packages/server      API, bot do Telegram e agendador; monta os subprojetos
packages/miniapp     Mini App do Telegram (Preact + Vite)
packages/connectors  conectores externos (Google Agenda)
packages/finance     subprojeto de finanças (ex-Jatobá Finance)
packages/trip        subprojeto de viagens (ex-Partiu)
config/              exemplo de rotina e gamificação
```

Regras de dependência, conferidas por `test/arquitetura.test.ts`: `core` não depende de nada; `finance`, `trip`, `connectors` e `miniapp` dependem só de `core`; só o `server` junta tudo.

## Desenvolvimento

Requer Node 26 (veja `.nvmrc`). O servidor roda o TypeScript direto no Node, sem etapa de build.

```bash
npm ci
npm run lint        # Biome
npm run typecheck   # tsc em todos os pacotes
npm test            # Vitest (TEST_DATABASE_URL liga os testes com Postgres)
npm run build       # build do Mini App
npm start           # sobe o servidor
```

## Rodar no servidor

```bash
cp .env.example .env          # preencha POSTGRES_PASSWORD
docker compose up -d --build
```

Detalhes, backup e restauração em [docs/operacao.md](docs/operacao.md); o bot do Telegram em [docs/telegram.md](docs/telegram.md); o Mini App em [docs/miniapp.md](docs/miniapp.md).

## Como o Mini App é acessado

**Em validação (#10).** Opção A: o Mini App fica só na tailnet (`https://my-board.<tailnet>.ts.net/app/`), nada público. O Telegram abre a página no próprio aparelho, que precisa estar com o Tailscale ligado; sem ele, o Mini App não carrega, mas o bot continua funcionando. O roteiro de testes e o plano B estão em [docs/miniapp.md](docs/miniapp.md#testar-nos-aparelhos-10).

## Licença

[MIT](LICENSE). Projeto independente feito no Brasil.
