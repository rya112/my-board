# XP

Cada tarefa concluída rende XP. O XP só conta o que você fez: atrasar, adiar ou deixar vencer nunca tira pontos. As regras ficam em **⭐ XP**, no rodapé da tela Hoje, e cada uma pode ser desligada. O XP inteiro também.

## Regras

| Regra | Padrão | Como desligar |
|---|---|---|
| XP por esforço | P = 5, M = 10, G = 20 | Pôr 0 no esforço |
| Bônus da frente em foco | Sem frente | Deixar a etiqueta vazia |
| Teto por dia | 200 XP | Deixar vazio |
| Mínimo entre criar e concluir (anti-farm) | 5 minutos | Deixar vazio |

- **Frente em foco.** A frente de uma tarefa é uma etiqueta no título: "editar roteiro #conteudo". Na tela ⭐ XP você escolhe a etiqueta em foco e o bônus, em porcentagem sobre o XP do esforço (de 1% a 300%). Maiúsculas e acentos não contam: `#Conteúdo` e `#conteudo` são a mesma frente. A captura guarda a etiqueta no título.
- **Teto por dia.** Quando o saldo do dia chega ao teto, as próximas conclusões rendem só o que falta, e depois nada. O teto recomeça à meia-noite (no fuso do celular).
- **Anti-farm.** Tarefa concluída menos de N minutos depois de criada não rende XP. A barra "Concluída" diz isso.
- **Recorrentes** (#13): cada ocorrência rende à parte.
- **Missões** (#17): marcar uma [missão semanal](missoes.md) rende o XP extra dela, fora do teto do dia.

Mudar as regras vale para as próximas conclusões. O que já entrou não é recalculado.

## Livro-razão

O XP fica numa tabela que só aceita inserção (`xp_lancamentos`, no banco do celular). Cada conclusão gera um lançamento, mesmo quando rende 0 por causa de uma regra: assim dá para saber por que não rendeu.

Desfazer uma conclusão não apaga nada: gera um **estorno**, um lançamento com o valor inverso, no mesmo dia em que o XP tinha entrado. Assim o saldo de cada dia continua certo. Concluir de novo rende de novo.

Os únicos lançamentos negativos são os estornos e os resgates que você fizer na [loja de recompensas](progresso.md). Não existe perda de pontos por atraso. Na tela ⭐ XP, "Hoje" é o que você ganhou no dia e "Total" é o saldo, já descontados os resgates.

O livro vai no [backup](backup.md). Um backup feito antes do XP restaura com o livro vazio: conclusões antigas não rendem XP retroativo.
