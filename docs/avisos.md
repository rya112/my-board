# Avisos

O My Board manda dois avisos por dia, agendados no próprio celular. Não usa serviço de push, e nada sai do aparelho.

- **Resumo da manhã** (padrão 07:00): o que vence no dia, com as atrasadas primeiro e quantas estão sem prazo. Com a [agenda](agenda.md) ligada, também os eventos do dia.
- **Check-in da noite** (padrão 21:30): o que ficou em aberto. Só sai se houver algo em aberto.
- **Fechamento da semana** (domingo, padrão 19:00): o resultado da [semana cumprida](semana.md), se ela estiver ligada.

Os horários, as férias (um período em que nada sai, e em que a [rotina](rotina.md) fica suspensa) e o liga/desliga ficam em **🔔 Avisos**, no rodapé da tela Hoje.

## Botões na notificação

| Aviso | Botões |
|---|---|
| Com uma tarefa só | Concluir · Adiar para amanhã |
| Check-in com várias tarefas | Adiar todas para amanhã |
| Resumo com várias tarefas | Nenhum: tocar abre o app |

O botão abre o app e faz a mudança, com **Desfazer**. "Adiar todas" é uma ação em lote: o app mostra quantas e quais tarefas vão mudar, e só adia depois do "sim" (princípio 4 da [arquitetura](arquitetura.md)). Se a notificação for antiga, vale o que está no app agora: tarefa já concluída não muda, e "amanhã" é o dia seguinte a hoje.

## Permissão

Os avisos começam desligados. O app pede a permissão de notificação do Android só quando a pessoa toca em **Ligar avisos**, com a explicação na tela. Sem a permissão, nada é agendado, e a tela diz onde liberar.

O alarme exato não é pedido. Sem ele, o Android pode atrasar o aviso em alguns minutos, o que basta para um resumo. Quem liberar o alarme exato nas configurações do Android tem o aviso na hora.

## Como o agendamento funciona

- O app agenda as duas próximas semanas de avisos (até 28 notificações, ids 1000–1027), com o texto calculado a partir das tarefas, e o aviso do domingo desta semana (id 1028).
- Cada mudança em tarefas ou na configuração refaz o plano, e o app refaz de novo ao abrir e ao voltar para a tela. Por isso o texto de hoje está sempre em dia.
- O texto dos dias seguintes supõe que nada muda até lá. Quem não abrir o app continua recebendo os avisos por duas semanas.
- Depois de reiniciar o celular, o plugin de notificações rearma os alarmes sozinho.

Código: o plano é puro, em `packages/core/src/avisos.ts`. O agendamento fica em `packages/app/src/avisos/`.

## Limites conhecidos

- **Mudança de fuso:** os horários se ajustam na próxima vez que o app abrir. Até lá, os avisos já agendados saem no horário do fuso antigo.
- **Celular desligado:** ao religar, o Android entrega de uma vez os avisos que deveriam ter saído com ele desligado.
- **Economia de bateria:** alguns fabricantes fecham apps em segundo plano e seguram os alarmes. Se os avisos não chegarem:
  - **Xiaomi / POCO / Redmi:** Configurações › Apps › My Board › Economia de bateria › **Sem restrições**, e ligue o **Início automático**.
  - **Samsung:** Configurações › Bateria › Limites de uso em segundo plano: tire o My Board de "apps em suspensão" e "apps em suspensão profunda".
  - **Motorola e outros:** Configurações › Apps › My Board › Bateria › **Sem restrições**.

Testado no emulador do CI: liga os avisos, espera o check-in sair e toca em "Concluir" com o app fechado. Em aparelho real, teste com a economia de bateria ligada.
