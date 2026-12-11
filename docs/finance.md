# Finanças (ex-Jatobá)

O Jatobá Finance vira o subprojeto de finanças do My Board (#19), no pacote `packages/finance`. Ele lê os extratos que a pessoa baixa do banco, sugere a categoria de cada lançamento e mostra metas e assinaturas. Tudo fica no celular, no banco próprio do subprojeto ([subprojetos](subprojetos.md)).

## Em que pé está

A migração sai em partes:

| Parte | O que traz | Estado |
| --- | --- | --- |
| 1 | Leitura de OFX e do CSV da fatura do C6, importação sem duplicar, categorias e regras, revisão, possíveis duplicados | Este PR |
| 2 | Metas, assinaturas, resumo do mês e ajustes (categorias, regras e contas) | A seguir |
| 3 | A aba Finanças no app, os cards e as sugestões na tela Hoje, e o liga/desliga | A seguir |
| 4 | Trazer os dados do Jatobá atual e conferir os totais de agosto a outubro | A seguir |

Até a parte 3, o finance não aparece no app: o pacote existe, mas não está registrado em `MODULOS`.

## Como funciona

- **Importar:** OFX 1.x e 2.x (conta e cartão, Windows-1252 e UTF-8) e o CSV da fatura do C6. Cada lançamento ganha uma impressão digital (data, valor, descrição, cartão, parcela e ocorrência no arquivo). Por isso, importar de novo o mesmo período não duplica nada, nem quando o C6 troca os FITIDs. A regra da impressão é a mesma do Jatobá, para os dados trazidos de lá continuarem barrando reimportações.
- **Mês de competência:** na conta, o mês da data. Na fatura do C6, o mês do vencimento: último dia de compra mais 10 dias. Assim, uma parcela com a data da compra original cai na fatura certa.
- **Categorias:** 25 categorias em três grupos: despesa, receita e movimentação, que não conta como gasto. A sugestão vem, nesta ordem:
  1. das regras da pessoa;
  2. das regras do sistema (fatura, investimentos, salário, tarifas);
  3. da categoria que o C6 põe na fatura.

  Um estorno sem regra herda a categoria da compra que ele devolve, se ela for da mesma conta, com o mesmo valor e de até 60 dias antes. Na revisão, a pessoa confirma ou corrige. Com "usar sempre", a correção vira regra para os parecidos. Categoria escolhida à mão nunca é sobrescrita.
- **Possíveis duplicados:** quando o banco muda o texto de um lançamento entre duas exportações, a cópia entra como suspeita: mesma conta, data e valor, outro texto. Ela fica fora da revisão até a pessoa decidir se é o mesmo lançamento ou se são dois.
- **Só fictícios no repositório:** os extratos de teste em `packages/finance/test/fixtures` são inventados. O `.gitignore` barra `.ofx` e `.csv` em qualquer outro lugar.

## O que ficou no Jatobá

O Jatobá rodava num servidor. Ficaram de fora:

- o login;
- o bot do Telegram;
- o agendador;
- o backup com `age`, porque o backup do My Board já leva o bloco do finance, criptografado;
- a sugestão de categoria pela IA.

Pela regra do subprojeto, nenhum dado financeiro sai do aparelho, nem para a IA. As sugestões da IA que vierem com os dados do Jatobá continuam valendo até uma regra nova vencer.

O banco passou de Postgres para SQLite numa migração só, com o esquema final do Jatobá e os nomes em português. Os testes de banco, que lá precisavam de um Postgres, aqui rodam sempre, num SQLite em memória.
