# Avisos

O My Board manda até dois avisos por dia, agendados no próprio celular, sem serviço de push.

- **Resumo da manhã** (padrão 07:00): os compromissos do dia e as tarefas que vencem, com as atrasadas primeiro.
- **Check-in da noite** (padrão 21:30): as tarefas em aberto. Só sai se houver alguma.

Cada aviso fala só do que está ligado, a [agenda](calendar.md) e as [tarefas do Google](google-tasks.md). Sem nenhuma das duas, nada é agendado. Os horários, as férias (um período em que nada sai) e o liga/desliga ficam em **🔔 Avisos**, no rodapé da tela Hoje.

## Limite importante: a última leitura

O texto é montado quando o app lê a agenda e as tarefas: ao abrir, ao voltar para ele e em **Atualizar**. Com o app fechado, ele não lê de novo. Uma tarefa concluída no Google à tarde ainda aparece no check-in da noite se o My Board não foi aberto depois.

O app deixa agendadas as duas próximas semanas (até 28 notificações, ids 1000–1027). Quem não abrir o app continua recebendo os avisos nesse período, com o que se sabia na última leitura.

## Permissão

Os avisos começam desligados. O app pede a permissão de notificação só quando a pessoa toca em **Ligar avisos**. O alarme exato não é pedido: sem ele, o Android pode atrasar o aviso em alguns minutos.

## Outros limites

- **Mudança de fuso:** os horários se ajustam na próxima vez que o app abrir.
- **Celular desligado:** ao religar, o Android entrega de uma vez os avisos que deveriam ter saído.
- **Economia de bateria:** alguns fabricantes seguram os alarmes. Se os avisos não chegarem:
  - **Xiaomi / POCO / Redmi:** Configurações › Apps › My Board › Economia de bateria › **Sem restrições**, e ligue o **Início automático**.
  - **Samsung:** Configurações › Bateria › Limites de uso em segundo plano: tire o My Board de "apps em suspensão" e "apps em suspensão profunda".
  - **Motorola e outros:** Configurações › Apps › My Board › Bateria › **Sem restrições**.

Código: o plano é puro, em `packages/core/src/reminders.ts`. O agendamento fica em `packages/app/src/reminders/`.
