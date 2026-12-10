# Semana cumprida

A sequência do My Board conta semanas, não dias: descanso faz parte do plano. Uma semana vai de segunda a domingo. Ela é **cumprida** quando cada meta foi atingida. A configuração fica em **🏁 Semana**, no rodapé da tela Hoje, e vem desligada.

## Metas

Cada meta é de uma frente, a `#etiqueta` no título da tarefa, a mesma do [XP](xp.md). A meta diz em quantos dias da semana a frente precisa de pelo menos uma tarefa concluída:

| Exemplo | Quer dizer |
|---|---|
| `#estudo` em 4 dias úteis | Em 4 dias de segunda a sexta, pelo menos uma tarefa com `#estudo` concluída |
| `#peca` em 1 dia | A peça da semana publicada: uma tarefa com `#peca` concluída em qualquer dia |

- Contam dias diferentes: três tarefas `#estudo` no mesmo dia são um dia.
- O que conta é o dia em que a tarefa foi concluída. Numa recorrente, cada ocorrência concluída conta no seu dia. Para o bloco de estudo da [rotina](rotina.md) contar, crie uma tarefa recorrente com a etiqueta, por exemplo "Estudar #estudo nos dias úteis".
- Desfazer a conclusão tira o dia da meta.
- Cabem até 10 metas.

## Sequência

A sequência é o número de semanas cumpridas seguidas, da mais recente para trás:

- **Cumprida**: conta.
- **Não cumprida**: a sequência recomeça.
- **Congelada**: não conta nem quebra.
- A semana atual entra na sequência assim que for cumprida. Se ainda não foi, ela não muda nada até o domingo acabar.

Nada tira pontos de XP: a semana é só a sequência.

## Congelamento

Uma semana que tem dias congelados e não cumpriu as metas fica **congelada**. Se cumpriu mesmo assim, conta como cumprida. Os dias congelados são:

- as **férias** de [🔔 Avisos](avisos.md);
- os dias com um evento **"Férias"** na [agenda](agenda.md), quando ela está ligada (o mesmo que suspende a rotina);
- os dias em **pausa**, pelo botão Pausar da tela. A pausa vale de hoje até o dia em que você tocar em Retomar; esse dia também fica em pausa;
- os dias antes de ligar a semana. Por isso a primeira semana não quebra a sequência.

Desligar e ligar de novo funciona como uma pausa: as semanas em que ficou desligada não contam nem quebram.

## Semanas fechadas

Quando uma semana termina, o app grava o resultado dela numa tabela que só aceita inserção (`semanas`, no banco do celular). Mudar as metas ou as férias depois vale para a semana atual e as próximas; o passado fica como foi. O app fecha as semanas na próxima vez que abre, então elas são fechadas com as férias e a agenda daquele momento.

Se a agenda está ligada mas não pôde ser lida, o app espera para fechar. Assim uma semana de férias marcada na agenda não fecha como não cumprida.

As semanas fechadas e a configuração vão no [backup](backup.md).

## Aviso de domingo

Com os avisos ligados, sai uma notificação no domingo (padrão 19:00, ou sem aviso) com o resultado da semana:

- **🏁 Semana cumprida**: a sequência com esta semana e as metas.
- **🗓️ Fechando a semana**: o que falta e que dá até meia-noite.
- **🧊 Semana com descanso**: a semana tem dias congelados e não quebra a sequência.

Se houver [missões](missoes.md) ainda não marcadas, o aviso termina com uma linha sobre elas.

O texto é refeito a cada conclusão, então sai com o que valer na hora. O aviso não sai em pausa, nem quando o domingo cai nas férias de 🔔 Avisos.

Código: as regras ficam em `packages/core/src/semana.ts`. O fechamento e o aviso ficam em `packages/app/src/semana.ts`, e a consulta no banco em `packages/app/src/banco/semanas.ts`.
