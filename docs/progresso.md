# Progresso

A tela **📈 Progresso**, no rodapé da tela Hoje, junta o nível, os mapas de calor, a árvore das semanas cumpridas e a loja de recompensas.

## Nível

O nível vem do XP **ganho**: conclusões menos estornos ([XP](xp.md)). Para ir do nível *n* ao *n*+1 são 100 × *n* XP:

| Nível | XP ganho |
|---|---|
| 1 | 0 |
| 2 | 100 |
| 3 | 300 |
| 4 | 600 |
| 10 | 4.500 |

Resgatar uma recompensa gasta o saldo, mas **não tira nível**: o nível conta o que você fez. A tela também mostra o XP ganho nesta semana (de segunda a domingo) e o saldo para a loja.

## Mapas de calor

- **Dias.** As últimas 12 semanas, uma coluna por semana (de segunda a domingo). A cor diz quantas tarefas foram concluídas no dia, em faixas fixas: 0, 1, 2–3, 4–5, 6 ou mais. Conta como o [semana cumprida](semana.md) conta: conclusões desfeitas saem, e cada ocorrência de uma recorrente conta no seu dia. Hoje tem contorno; os dias que ainda não chegaram ficam vazios.
- **Semanas.** As últimas 26 semanas, pela [semana cumprida](semana.md): cumprida, congelada (férias ou pausa), não cumprida, e a atual com contorno. Semanas antes de ligar a semana, ou com a semana desligada, ficam vazias.

## A árvore

Um desenho próprio que cresce com o **total** de semanas cumpridas, inclusive a atual quando já foi cumprida. Uma semana não cumprida quebra a sequência, mas não corta a árvore.

| Semanas cumpridas | Estágio |
|---|---|
| 0 | semente |
| 1 | broto |
| 3 | muda |
| 6 | arvoreta |
| 12 | árvore |
| 24 | árvore com frutos |

## Loja de recompensas

Você define as recompensas e o custo de cada uma (por exemplo, um livro por 1.000 XP). Cabem até 30, e cada custo vai de 1 a 1.000.000 XP.

- **Resgatar** pede confirmação e só funciona se o saldo cobrir o custo: o saldo nunca fica negativo. Sem saldo, a loja mostra quanto falta.
- Um resgate é um **lançamento negativo** no livro-razão do XP (`xp_lancamentos`, motivo `resgate`, sem tarefa). A coluna `descricao` guarda o nome da recompensa no dia do resgate. Por isso, renomear ou remover uma recompensa não muda o histórico.
- O resgate não abre espaço no teto diário do XP: o teto conta só o que você ganhou no dia.
- O histórico mostra os resgates do mais novo para o mais antigo. Como o livro só aceita inserção, um resgate não se desfaz.

A loja (configuração `recompensas`) e os resgates vão no [backup](backup.md).
