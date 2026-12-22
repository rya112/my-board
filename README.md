# My Board

Os compromissos e as tarefas do Google do dia, num app Android simples. **Só lê:** não muda nada na sua agenda nem nas suas tarefas. Sem servidor e sem rastreamento.

## O que faz

- **Agenda:** os eventos de hoje do calendário do celular, sem login ([docs/calendar.md](docs/calendar.md)).
- **Tarefas:** as tarefas abertas do Google Tarefas, com a conta vinculada pelo login do Android ([docs/google-tasks.md](docs/google-tasks.md)).
- **Avisos:** resumo da manhã e check-in da noite, agendados no próprio celular ([docs/reminders.md](docs/reminders.md)).

Para criar, mudar ou concluir, use os apps do Google.

## Instalar

O APK sai em [Releases](https://github.com/rya112/my-board/releases), para Android 8 ou mais novo.

- **Passo a passo para quem nunca instalou um APK:** [docs/installation.md](docs/installation.md).
- **Conferir o checksum e o certificado de assinatura:** [docs/release.md](docs/release.md#conferir-o-apk).

## Privacidade

- Não há servidor do My Board, analytics nem telemetria.
- Os eventos da agenda não saem do celular e não são gravados pelo app.
- As tarefas vêm direto do Google para o celular, com permissão só de leitura. A última leitura fica na área privada do app; desvincular apaga.
- O app não vê a sua senha nem guarda o token de acesso: quem cuida do login é o Android.

A tabela completa do que sai do aparelho está em [docs/architecture.md](docs/architecture.md#o-que-sai-do-aparelho).

## Desenvolvimento

Requer Node 26 (veja `.nvmrc`).

```
packages/core   regras puras: datas, agenda, tarefas e avisos (sem I/O)
packages/app    o app (Preact + Vite; Android com Capacitor)
```

```bash
npm ci
npm run lint        # Biome
npm run typecheck   # tsc em todos os pacotes
npm test            # Vitest
npm run build       # build do app
npm run dev -w @my-board/app   # o app no navegador, com dados de exemplo
```

## Contribuir

Comece por uma issue; veja o [CONTRIBUTING.md](CONTRIBUTING.md) e o [código de conduta](CODE_OF_CONDUCT.md). Falha de segurança: não abra issue; siga o [SECURITY.md](SECURITY.md).

## Licença e contato

[MIT](LICENSE). Projeto independente feito no Brasil. Contato: contato@ricardoakatsuka.com.br.
