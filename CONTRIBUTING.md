# Como contribuir

Obrigado pelo interesse. O My Board é um projeto independente feito no Brasil, com um rumo bem definido. Por isso, **comece por uma issue**: conte o que quer mudar antes de escrever o código, para não gastar seu tempo num PR que não vai entrar.

- **Erro:** abra uma [issue](https://github.com/rya112/my-board/issues) com os passos, a versão do app (rodapé da tela Hoje) e o modelo do celular. Não anexe dados reais.
- **Ideia:** abra uma issue explicando o problema que ela resolve. O plano está nos [milestones](https://github.com/rya112/my-board/milestones).
- **Falha de segurança:** não abra issue. Siga o [SECURITY.md](SECURITY.md).

Ao participar, você concorda com o [código de conduta](CODE_OF_CONDUCT.md).

## O que não entra

Estes limites fazem parte do projeto e não estão em discussão:

- **Nada de rastreamento:** analytics, telemetria, anúncios, cookies.
- **Nada de escrever na agenda ou nas tarefas.** O app só lê.
- **Nada de servidor nem conta do My Board** (veja [docs/architecture.md](docs/architecture.md)).
- **Nenhuma conexão nova sem a pessoa ligar.** Hoje a única é a leitura das tarefas do Google, opcional. Uma conexão nova precisa de uma issue própria e de entrar na tabela "O que sai do aparelho".

## Preparar o ambiente

Requer Node 26 (veja `.nvmrc`). Para o APK, também o JDK 21 e o Android SDK.

```bash
npm ci
npm run dev -w @my-board/app   # o app no navegador, com dados de exemplo
```

No navegador, o app roda com uma agenda e tarefas de exemplo; as partes nativas (avisos, calendário, Google) só funcionam no Android.

## Antes de abrir o PR

```bash
npm run lint        # Biome (npm run format corrige a formatação)
npm run typecheck   # tsc em todos os pacotes
npm test            # Vitest
npm run build       # build do app
```

O CI roda tudo isso, gera o APK de teste e faz um teste de fumaça no emulador Android. O PR só entra com o CI verde.

## Como o código é organizado

- `packages/core`: regras puras (datas, agenda, tarefas, avisos), sem I/O. Não depende de nada. Regras novas entram aqui, com teste em `packages/core/test`.
- `packages/app`: telas (Preact), avisos e plugins nativos. Testes em `packages/app/test`.
- `test/architecture.test.ts` confere as regras de dependência entre os pacotes.

## Estilo

- **Inglês** no código: nomes de arquivos, funções e variáveis, comentários, testes, scripts e CI.
- **Português** na documentação, nos textos que aparecem no app, nas issues, nos commits e nos PRs.
- Textos da tela curtos e diretos, sem jargão. Pense em quem não é de TI.
- Acessibilidade: botões com nome para o leitor de tela, contraste e alvos de toque grandes.
- Mudou um comportamento? Atualize o doc da tela em [docs](docs).

## O PR

- Um assunto por PR, ligado à issue (`Closes #N` na descrição).
- Diga o que mudou, por quê, e como testar no celular.
- Sem segredos no código: chaves, senhas e certificados ficam fora do repositório (o CI roda o gitleaks).

Ao contribuir, você concorda em licenciar sua contribuição sob a [licença MIT](LICENSE) do projeto.
