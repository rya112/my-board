# Finanças (ex-Jatobá)

O Jatobá Finance vira o subprojeto de finanças do My Board (#19), no pacote `packages/finance`. Ele lê os extratos que a pessoa baixa do banco, sugere a categoria de cada lançamento e mostra metas e assinaturas. Tudo fica no celular, no banco próprio do subprojeto ([subprojetos](subprojetos.md)).

## Em que pé está

A migração sai em partes:

| Parte | O que traz | Estado |
| --- | --- | --- |
| 1 | Leitura de OFX e do CSV da fatura do C6, importação sem duplicar, categorias e regras, revisão, possíveis duplicados | Feito (#62) |
| 2 | Metas, assinaturas, resumo do mês, ajustes (categorias, regras e contas) e detalhe do lançamento | Feito (#63) |
| 3a | Finanças no app: liga/desliga, aba com importação, Revisar (com duplicados) e Lançamentos, cards e sugestões na tela Hoje | Feito (#64) |
| 3b | Na aba: resumo do mês, metas, assinaturas, ajustes e detalhe do lançamento | Feito (#65) |
| 4 | Trazer os dados do Jatobá atual e conferir os totais de agosto a outubro | Este PR |

## No app

Ligue em **🧩 Subprojetos → Ligar Finanças** e toque em **Abrir Finanças**.

- **Início:** em **Escolher arquivos**, um ou mais extratos de uma vez. Cada arquivo mostra quantos lançamentos são novos, quantos já existiam e os avisos da leitura. Um arquivo que não é extrato aparece com o motivo, sem atrapalhar os outros. Embaixo ficam o que falta revisar e o resumo do mês mais recente.
- **Revisar:**
  - primeiro os possíveis duplicados, com "É o mesmo" e "São dois";
  - depois as categorias: os lançamentos sem sugestão vêm antes, e cada um traz a origem da sugestão (regra, categoria do banco ou estorno);
  - "Usar sempre que a descrição contiver" cria uma regra para os parecidos;
  - "Salvar os N com categoria" grava a página inteira.

  Uma sugestão aceita como veio continua marcada com a origem dela. Uma categoria trocada ou uma regra nova ficam como escolha à mão.
- **Lançamentos:** filtro por mês de competência e por categoria (inclusive "sem categoria"), 50 de cada vez. Tocar num lançamento abre o detalhe.
- **Um lançamento:** o que se sabe dele: data, mês, conta, parcela, valor em moeda estrangeira, categoria do banco, texto original, arquivo e meta. Ali dá para trocar a categoria (com "Usar sempre") e, se já foi revisado, "Voltar para revisão".
- **Mês:**
  - receitas, despesas e saldo do mês escolhido;
  - despesas e receitas por categoria, comparadas à média dos meses anteriores;
  - o que está sem categoria;
  - as movimentações, com o que saiu e o que entrou.

  Tocar numa categoria abre os lançamentos dela naquele mês. Um aviso lista as contas sem nenhum lançamento no mês, que pode ser um extrato que faltou importar.
- **Metas:**
  - criar meta com nome, valor, prazo opcional (mês e ano) e quanto já está guardado;
  - em cada meta: barra de progresso, a situação (no ritmo, abaixo, sem prazo, atingida), registrar "Guardei" ou "Retirei", o histórico, editar, arquivar e apagar;
  - "Aportes e resgates sem meta" lista os do extrato, para ligar a uma meta.
- **Assinaturas:** as ativas, com o total por mês, a próxima cobrança, os reajustes e as atrasadas, e também as que pararam. "Não é assinatura" tira da lista e pode ser desfeito.
- **Ajustes:**
  - categorias por grupo: criar, renomear, mudar o tipo e apagar, movendo os lançamentos para outra ou devolvendo para a revisão;
  - regras: as suas primeiro, cada uma com quantos lançamentos classifica; criar, editar e apagar;
  - os nomes das contas e cartões.

**Na tela Hoje**, com o finance ligado, aparecem até três cards:
- o que falta revisar;
- o resumo do mês mais recente;
- as metas.

Aparecem também duas sugestões de tarefa:
- **"Revisar N lançamentos":** uma a cada extrato importado.
- **"Fechar <mês>: importar os extratos e revisar":** a partir do dia 3. O prazo é o dia 10; vista depois do dia 10, ela chega sem prazo, para não nascer atrasada.

Em 🧩 Subprojetos, a saúde mostra a data do último extrato importado e pede atenção depois de 45 dias sem importar.

## Como funciona

- **Importar:** OFX 1.x e 2.x (conta e cartão, Windows-1252 e UTF-8) e o CSV da fatura do C6. Cada lançamento ganha uma impressão digital (data, valor, descrição, cartão, parcela e ocorrência no arquivo). Por isso, importar de novo o mesmo período não duplica nada, nem quando o C6 troca os FITIDs. A regra da impressão é a mesma do Jatobá, para os dados trazidos de lá continuarem barrando reimportações.
- **Mês de competência:** na conta, o mês da data. Na fatura do C6, o mês do vencimento: último dia de compra mais 10 dias. Assim, uma parcela com a data da compra original cai na fatura certa.
- **Categorias:** 25 categorias em três grupos: despesa, receita e movimentação, que não conta como gasto. A sugestão vem, nesta ordem:
  1. das regras da pessoa;
  2. das regras do sistema (fatura, investimentos, salário, tarifas);
  3. da categoria que o C6 põe na fatura.

  Um estorno sem regra herda a categoria da compra que ele devolve, se ela for da mesma conta, com o mesmo valor e de até 60 dias antes. Na revisão, a pessoa confirma ou corrige. Com "usar sempre", a correção vira regra para os parecidos. Categoria escolhida à mão nunca é sobrescrita.
- **Possíveis duplicados:** quando o banco muda o texto de um lançamento entre duas exportações, a cópia entra como suspeita: mesma conta, data e valor, outro texto. Ela fica fora da revisão até a pessoa decidir se é o mesmo lançamento ou se são dois.
- **Resumo do mês:** receitas, despesas e saldo do mês de competência, por categoria, com a média dos até 3 meses anteriores. Estornos descontam da categoria. Movimentações (fatura, transferências, aportes) não contam como gasto e aparecem à parte, com o que saiu e o que entrou. A cobertura mostra quais contas têm lançamentos no mês, para notar um extrato que faltou importar.
- **Metas:** valor alvo e prazo opcional. O guardado é a soma do que a pessoa registra à mão e dos aportes e resgates do extrato ligados à meta, cada um a uma meta só. Com prazo, mostra quanto guardar por mês e se o ritmo dos últimos 3 meses basta. Sem prazo, mostra em quantos meses chega.
- **Assinaturas:** detectadas sozinhas. São gastos no mesmo estabelecimento, na mesma conta, com valor parecido e por volta de uma vez por mês. Parcelas e movimentações ficam de fora. Mostra reajuste, próxima cobrança e as que pararam. "Não é assinatura" tira da lista, e dá para desfazer. "Parou" e "atrasada" contam a partir do último dia importado de cada conta, não de hoje.
- **Ajustes:**
  - Criar, renomear e apagar categorias. Ao apagar, dá para mover os lançamentos e as regras para outra. O nome antigo fica como apelido, para a categoria do C6 continuar caindo nela.
  - Criar, editar e apagar regras, aplicadas na hora.
  - Renomear contas.
- **Um lançamento:** todos os detalhes, inclusive de que arquivo veio e a que meta está ligado. "Voltar para revisão" desfaz a escolha e restaura a sugestão automática.
- **Só fictícios no repositório:** os extratos de teste em `packages/finance/test/fixtures` são inventados. O `.gitignore` barra `.ofx` e `.csv` em qualquer outro lugar.

## Trazer os dados do Jatobá

O Jatobá exporta tudo num arquivo. No app, **Finanças → Ajustes → Trazer do Jatobá** troca o que está em Finanças pelo conteúdo do arquivo e confere os totais.

### 1. Exportar, no computador do Jatobá

Copie [`packages/finance/scripts/exportar-jatoba.sql`](../packages/finance/scripts/exportar-jatoba.sql) para a pasta do Jatobá. Ali, com o Jatobá rodando, execute:

```sh
docker compose cp exportar-jatoba.sql postgres:/tmp/exportar-jatoba.sql
docker compose exec postgres psql -U jatoba -d jatoba -X -A -t -q -v ON_ERROR_STOP=1 -f /tmp/exportar-jatoba.sql -o /tmp/jatoba-para-my-board.json
docker compose cp postgres:/tmp/jatoba-para-my-board.json .
docker compose exec postgres rm /tmp/exportar-jatoba.sql /tmp/jatoba-para-my-board.json
```

O script só lê o banco e entra pelo `psql` do próprio contêiner, sem pedir senha. Os comandos funcionam no PowerShell, no Git Bash e no servidor.

O arquivo `jatoba-para-my-board.json` traz:

- as contas, as importações, as categorias, as regras, os lançamentos, as metas e as assinaturas ignoradas, já com os nomes do My Board;
- os totais de cada mês e moeda, calculados no Postgres com a mesma regra do resumo do mês do Jatobá.

Ficam de fora as sessões, o estado do login e as sugestões guardadas da IA. As categorias que a IA já deu continuam nos lançamentos.

### 2. Levar o arquivo ao celular

O arquivo tem todos os seus dados financeiros. Passe pelo cabo USB, não por nuvem nem por mensagem. Depois de trazer, apague as cópias do computador e do celular. O `.gitignore` barra `jatoba-para-my-board*.json` no repositório.

### 3. Trazer e conferir

Em **Ajustes → Trazer do Jatobá**, escolha o arquivo. Se Finanças já tiver dados, o app pede confirmação antes de trocar.

Tudo roda numa transação só. Depois de gravar, o app refaz o resumo de cada mês no aparelho e compara receitas, despesas e número de lançamentos com os totais do Jatobá. Um mês que só existe de um lado também conta como diferença.

- **Se todos batem:** a tela lista os meses com ✓.
- **Se algum não bate:** nada é gravado, e a tela mostra os dois totais do mês diferente.

Para os meses de agosto a outubro, compare também com a página Mês do Jatobá antes de desligá-lo.

Os extratos importados depois caem nas mesmas contas e não duplicam lançamentos. O hash da conta e a impressão digital seguem a mesma regra do Jatobá.

### Como isso foi testado

A exportação de exemplo em `packages/finance/test/fixtures/jatoba-exportacao.json` saiu do código do próprio Jatobá. As migrações, a importação dos extratos fictícios, as metas e os ajustes rodaram num Postgres em memória (PGlite), e depois o `exportar-jatoba.sql` exportou o resultado. Ali, a conferência de cada mês bateu com o `monthSummary` do Jatobá.

O exemplo serve de base para:

- os testes do finance;
- o teste no navegador;
- a fumaça no emulador, que traz o arquivo no SQLite do Android.

## O que ficou no Jatobá

O Jatobá rodava num servidor. Ficaram de fora:

- o login;
- o bot do Telegram;
- o agendador;
- o backup com `age`, porque o backup do My Board já leva o bloco do finance, criptografado;
- a sugestão de categoria pela IA.

Pela regra do subprojeto, nenhum dado financeiro sai do aparelho, nem para a IA. As sugestões da IA que vierem com os dados do Jatobá continuam valendo até uma regra nova vencer.

O banco passou de Postgres para SQLite numa migração só, com o esquema final do Jatobá e os nomes em português. Os testes de banco, que lá precisavam de um Postgres, aqui rodam sempre, num SQLite em memória.
