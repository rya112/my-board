# My Board

Painel pessoal da vida num app Android: tarefas, rotina e agenda, com gamificação configurável. **Local-first:** tudo fica no seu celular, sem servidor, sem conta e sem rastreamento.

> **Em construção.** O plano está nas [issues](https://github.com/rya112/my-board/issues) e nos [milestones](https://github.com/rya112/my-board/milestones). O porquê do desenho está em [docs/arquitetura.md](docs/arquitetura.md).

## O que faz

<p>
  <img src="docs/telas/hoje.png" alt="Tela Hoje: anel com 1 de 3 tarefas feitas, uma tarefa atrasada, uma para hoje e uma feita" width="240">
  <img src="docs/telas/missoes.png" alt="Tela Missões: três missões da semana com o XP extra de cada uma" width="240">
  <img src="docs/telas/progresso.png" alt="Tela Progresso: nível 1 com 60 XP, árvore das semanas cumpridas e mapa de calor dos dias" width="240">
</p>

- **Hoje:** o que vence hoje, com as atrasadas primeiro. Anote em linguagem natural ("pagar IPVA sexta") e confirme; conclua ou adie com um toque. O que não é tarefa vai para 💡 Ideias.
- **Avisos:** resumo da manhã e check-in da noite, agendados no próprio celular ([docs/avisos.md](docs/avisos.md)).
- **Agenda e rotina:** os eventos do calendário do celular na tela Hoje, e blocos fixos da semana num calendário "Rotina" local ([docs/agenda.md](docs/agenda.md), [docs/rotina.md](docs/rotina.md)).
- **XP:** pontos pelo esforço, cada regra pode ser desligada, e atraso nunca tira pontos ([docs/xp.md](docs/xp.md)).
- **Semana cumprida:** a sequência é de semanas, não de dias; férias e pausa congelam a semana em vez de quebrar a sequência ([docs/semana.md](docs/semana.md)).
- **Missões:** missões semanais da frente em foco, com XP extra e prazo até domingo ([docs/missoes.md](docs/missoes.md)).
- **Progresso:** nível, mapas de calor, uma árvore que cresce com as semanas e uma loja de recompensas que você define ([docs/progresso.md](docs/progresso.md)).
- **Captura com IA:** opcional, com a sua chave da Anthropic ([docs/ia.md](docs/ia.md)).
- **Backup:** um arquivo criptografado com senha, guardado onde você escolher ([docs/backup.md](docs/backup.md)).

As capturas usam os dados de exemplo da versão de desenvolvimento.

## Instalar

O APK sai em [Releases](https://github.com/rya112/my-board/releases), para Android 8 ou mais novo.

- **Passo a passo para quem nunca instalou um APK**, com primeiro uso e backup: [docs/instalacao.md](docs/instalacao.md).
- **Conferir o checksum e o certificado de assinatura** antes de instalar: [docs/release.md](docs/release.md#conferir-o-apk).

## Privacidade

- Os dados ficam no aparelho. Sem servidor, sem conta. Nada de analytics, telemetria ou SDK de terceiros.
- Nada sai do celular por padrão. A captura com IA é opcional, usa a chave da própria pessoa e manda só o texto capturado e a data de hoje para a Anthropic ([docs/ia.md](docs/ia.md)).
- A agenda só lê o calendário do celular; os eventos não saem dele. A rotina escreve só no calendário "Rotina", que o app cria.
- O backup só sai quando a pessoa exporta, e sai criptografado. O backup automático do Android fica desligado para o app.

A tabela completa do que sai do aparelho está em [docs/arquitetura.md](docs/arquitetura.md#o-que-sai-do-aparelho).

## Estrutura

```
packages/core   domínio puro: tarefas, datas, captura, regras de XP (sem I/O)
packages/app    o app (Preact + Vite; Android com Capacitor)
```

Regras de dependência, conferidas por `test/arquitetura.test.ts`: `core` não depende de nada; o `app` junta tudo. Finanças (ex-Jatobá) e viagens (ex-Partiu) entram como subprojetos, em `packages/finance` e `packages/trip`, dependendo só de `core` ([docs/subprojetos.md](docs/subprojetos.md)).

## Desenvolvimento

Requer Node 26 (veja `.nvmrc`).

```bash
npm ci
npm run lint        # Biome
npm run typecheck   # tsc em todos os pacotes
npm test            # Vitest
npm run build       # build do app
npm run dev -w @my-board/app   # o app no navegador, com dados de exemplo
```

## Contribuir

Comece por uma issue. Como preparar o ambiente, o que não entra no projeto e o estilo do código estão no [CONTRIBUTING.md](CONTRIBUTING.md). Vale o [código de conduta](CODE_OF_CONDUCT.md).

Falha de segurança: não abra issue; siga o [SECURITY.md](SECURITY.md).

## Licença e contato

[MIT](LICENSE). Projeto independente feito no Brasil. Contato: contato@ricardoakatsuka.com.br.
