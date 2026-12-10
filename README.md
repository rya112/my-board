# My Board

Painel pessoal da vida num app Android: tarefas, rotina e agenda, com gamificação configurável. **Local-first:** tudo fica no seu celular, sem servidor, sem conta e sem rastreamento.

> **Em construção.** O plano está nas [issues](https://github.com/rya112/my-board/issues) e nos [milestones](https://github.com/rya112/my-board/milestones). O porquê do desenho está em [docs/arquitetura.md](docs/arquitetura.md).

## Instalar

Baixe o APK em [Releases](https://github.com/rya112/my-board/releases). Antes de instalar, confira o checksum e o certificado de assinatura com os passos de [docs/release.md](docs/release.md#conferir-o-apk).

## Privacidade

- Os dados ficam no aparelho. Nada de analytics, telemetria ou SDK de terceiros.
- Nada sai do celular por padrão. A captura com IA é opcional, usa a chave da própria pessoa e manda só o texto capturado para a Anthropic ([docs/ia.md](docs/ia.md)).
- A agenda é opcional e só lê o calendário do celular; os eventos não saem dele ([docs/agenda.md](docs/agenda.md)).
- O XP é configurável, cada regra pode ser desligada, e atraso nunca tira pontos ([docs/xp.md](docs/xp.md)).
- A sequência é de semanas, não de dias: férias e pausa congelam a semana em vez de quebrar a sequência ([docs/semana.md](docs/semana.md)).
- Nível, mapas de calor e uma loja de recompensas que você define; resgatar gasta saldo, mas não tira nível ([docs/progresso.md](docs/progresso.md)).
- Missões semanais da frente em foco, com XP extra e prazo até domingo; o quadro de conteúdo continua fora do app ([docs/missoes.md](docs/missoes.md)).
- A rotina é opcional e escreve só num calendário "Rotina" local, que o app cria ([docs/rotina.md](docs/rotina.md)).
- O backup é um arquivo criptografado com senha, guardado onde você escolher.

Detalhes em [docs/arquitetura.md](docs/arquitetura.md#o-que-sai-do-aparelho).

## Estrutura

```
packages/core   domínio puro: tarefas, datas, captura, regras de XP (sem I/O)
packages/app    o app (Preact + Vite; Android com Capacitor)
```

Regras de dependência, conferidas por `test/arquitetura.test.ts`: `core` não depende de nada; o `app` junta tudo.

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

## Licença

[MIT](LICENSE). Projeto independente feito no Brasil.
