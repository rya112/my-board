# Subprojetos

O Jatobá (finanças) e o Partiu (viagens) passam a viver dentro do My Board como subprojetos: um repositório, uma instalação, uma tela Hoje. Esta página descreve a base em que eles entram (#18). A migração de cada um vem depois: finance em #19 e trip em #20.

```
packages/core       tarefas, rotina, XP e a interface Subprojeto
packages/finance    ex-Jatobá (#19)
packages/trip       ex-Partiu (#20)
packages/app        tela Hoje, abas dos subprojetos, banco, backup
```

O link **🧩 Subprojetos** fica no rodapé da tela Hoje. O finance já vem no app ([finanças](finance.md)) e o trip chega depois. Cada subprojeto ligado tem uma aba própria, aberta pelos cards dele na tela Hoje ou pelo botão **Abrir** em 🧩 Subprojetos. A do finance é `#financas`.

## Isolamento

- **Um banco por subprojeto.** Cada um tem o próprio arquivo SQLite (`myboard-finance`, `myboard-trip`) e as próprias migrações, na mesma regra do banco principal: só se acrescenta no fim. O banco principal (`myboard`) não tem tabela de subprojeto, e um subprojeto não lê o banco de outro.
- **Só `core`.** Um subprojeto depende só de `core`: não importa outro subprojeto nem o app. O teste de arquitetura (`test/arquitetura.test.ts`) confere isso nos `package.json` e nos `import`.
- **A conversa é pela interface `Subprojeto`** ([`packages/core/src/subprojetos.ts`](../packages/core/src/subprojetos.ts)):

| Membro | Para quê |
|---|---|
| `cards(hoje)` | Quadrinhos na tela Hoje (até 3 por subprojeto), ex.: metas do mês, próxima viagem |
| `tarefasSugeridas(hoje)` | Tarefas propostas, ex.: "Revisar 12 lançamentos", "Fechar o mês" |
| `tarefasEmSegundoPlano` | Trabalho periódico declarado, ex.: a vigia de preços do trip; intervalo mínimo de 15 min (o do WorkManager). Quem agenda é o #20 |
| `saude()` | Uma frase de estado para a tela 🧩 Subprojetos, ex.: "Último extrato importado ontem." |

Cada pacote exporta um `ModuloSubprojeto`: a descrição (id, nome, resumo), as migrações, as tabelas que vão no backup e `criar(banco)`, que recebe o banco dele já migrado. O app registra os módulos em `MODULOS` ([`packages/app/src/subprojetos.ts`](../packages/app/src/subprojetos.ts)) e recusa um módulo com problema (id desconhecido, nome de tabela inválido, intervalo curto demais).

Um subprojeto que falha ao responder não derruba a tela Hoje: os cards dele somem, e uma linha avisa e leva para 🧩 Subprojetos.

## Ligar e desligar

Em **🧩 Subprojetos**, cada um tem o seu botão. Todos começam desligados, e o app funciona com todos desligados.

- **Ligado:** o banco dele abre na primeira vez que é usado; os cards e as sugestões aparecem na tela Hoje; os dados entram no backup.
- **Desligado:** nada aparece na tela Hoje e nada entra no backup. Os dados **não são apagados**: continuam no arquivo dele no celular e voltam ao ligar de novo.

A escolha fica nas configurações (chave `subprojetos`), que vão no backup com o resto.

## Tarefas sugeridas

Uma sugestão só vira tarefa quando a pessoa toca em **Criar tarefa**. **Dispensar** tira a sugestão sem criar nada. Nos dois casos, a mesma sugestão não aparece de novo: o app guarda o id dela (as últimas 200).

Por isso o id muda com o período a que a sugestão se refere: `fechar-mes:2026-12` volta em janeiro como `fechar-mes:2027-01`. A tarefa criada é uma tarefa como as outras, com o esforço que o subprojeto propôs. Ela rende XP pelas mesmas regras ([XP](xp.md)), e a origem dela fica marcada com o id do subprojeto (`finance`, `trip`). Dois toques seguidos criam uma tarefa só.

## Backup

O arquivo ganha um bloco por subprojeto ligado, ao lado das tabelas do banco principal (formato em [backup](backup.md#formato-versão-1)):

```json
"subprojetos": {
  "finance": { "esquema": 3, "tabelas": { "metas": [], "lancamentos": [] } }
}
```

Cada bloco tem o esquema do banco do subprojeto e é convertido pelas regras dele, como o principal.

- **Linhas que apontam para outras.** Uma linha pode apontar para outra que vem depois dela na tabela: no finance, um estorno aponta para a compra que ele devolve. Por isso, na restauração, as chaves estrangeiras são conferidas só no fim da transação (`defer_foreign_keys`). Uma referência quebrada continua recusando o backup inteiro.
- **Restaurar** troca o banco principal e o de cada subprojeto que tem bloco no arquivo. As transações ficam uma dentro da outra: se qualquer linha de qualquer bloco for recusada, nada muda em nenhum banco. Fica um limite: cada arquivo confirma a própria transação, então uma falha no último COMMIT, o do banco principal, depois do de um subprojeto, deixaria os dois diferentes.
- **Subprojeto ligado sem bloco no arquivo** fica como está. Ele passa a desligado, porque as configurações do backup dizem isso, mas os dados não são apagados.
- **Bloco de um subprojeto que este app não tem** (backup de uma versão mais nova): o app recusa o arquivo inteiro e pede para atualizar.

## No navegador

No navegador, os subprojetos têm banco só no build de desenvolvimento (`npm run dev`) e no de testes (`npm run build:e2e --workspace @my-board/app`, que gera `dist-e2e`). Nesses dois casos, o banco é um SQLite na própria página: o sql.js, na versão asm.js, que dispensa mudar a política de segurança. Ele fica só na memória, então recarregar a página zera os dados.

O build normal e o APK não trazem o sql.js, e o CI confere isso. No aparelho, o banco é sempre o do plugin.

## Compartilhamento

Espaços com a família vêm com a sincronização (#42, #43). A regra já fica escrita no código (`PODE_COMPARTILHAR`): **finance nunca é compartilhado**; trip pode ter espaços da família, como uma viagem. A tela 🧩 Subprojetos avisa quando um subprojeto nunca é compartilhado.

## Privacidade

Um subprojeto segue as regras do app inteiro ([arquitetura](arquitetura.md#o-que-sai-do-aparelho)): nada sai do aparelho por padrão. Uma conexão nova, como as APIs de preços do trip, precisa da pessoa ligar e entra na tabela "O que sai do aparelho" junto com o subprojeto. Os dados de finance não vão para a IA, a menos que a pessoa capture o texto de propósito.
