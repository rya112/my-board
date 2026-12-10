# Missões semanais

As missões são metas da semana ligadas à frente em foco, que você marca à mão quando estiverem feitas. Ficam em **🎯 Missões**, no rodapé da tela Hoje.

O quadro de conteúdo continua no Obsidian ou na planilha: o My Board não é um CMS e só marca a missão.

## As missões

Já vêm três, do plano de transição:

| Missão | XP extra |
|---|---|
| Peça da semana publicada | 50 |
| Métricas de domingo registradas | 30 |
| Pós 5/5 | 50 |

Na mesma tela você muda o nome e o XP, remove ou cria missões (até 10, de 0 a 1.000 XP cada). Apagar todas deixa a lista vazia; ela não volta para as padrão.

## Prazo semanal

- Cada missão vale **uma vez por semana**, de segunda a domingo. Na segunda seguinte, todas voltam a ficar pendentes.
- Só dá para marcar ou desmarcar na semana atual. Uma missão não marcada até domingo só não rendeu XP: nada é tirado.
- Com a [semana cumprida](semana.md) ligada e o aviso de domingo ligado, o aviso lembra as missões que ainda faltam.

## XP

- Marcar lança o XP extra no livro-razão do [XP](xp.md) (motivo `missao`, com a semana em `ocorrencia` e a missão em `missao_id`).
- Desmarcar lança um **estorno** (motivo `missao-estorno`) no mesmo dia em que o XP entrou. Marcar de novo rende de novo.
- O XP extra das missões não come o teto diário, que conta só as tarefas. Ele conta para o nível e para o saldo da [loja](progresso.md).
- Com o XP desligado, a marcação fica registrada, mas rende 0.
- Mudar o XP ou remover uma missão não mexe no que já foi lançado.

As missões e as marcações vão no [backup](backup.md).
