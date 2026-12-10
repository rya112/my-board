# Agenda

A tela Hoje e o resumo da manhã podem mostrar os compromissos do calendário do próprio celular, junto com as tarefas. O app só lê: não cria, não muda e não apaga eventos.

## Ligar

A agenda começa desligada, e o app funciona normalmente sem ela. Em **📅 Agenda**, no rodapé da tela Hoje, a tela explica o que o app faz com o calendário. Só quando a pessoa toca em **Ligar agenda** o Android pede a permissão "Agenda" (`READ_CALENDAR`). Sem a permissão, nada é lido.

Ligada, a mesma tela lista os calendários do celular, com a conta de cada um. Os desmarcados não aparecem no app. O app guarda os desmarcados, não os marcados: um calendário novo entra sozinho.

**Desligar agenda** para de ler na hora. A permissão continua dada até a pessoa tirá-la nas configurações do Android (o app não consegue devolvê-la sozinho). Se a permissão for tirada com a agenda ligada, a tela Hoje avisa e leva para a tela da agenda.

## O que aparece

- **Tela Hoje**: a seção **Agenda**, com os eventos do dia, os de dia todo primeiro e depois pela hora. Sem botões: quem muda um evento é o app de calendário. O app lê de novo ao abrir e ao voltar para ele.
- **Resumo da manhã** ([avisos](avisos.md)): uma linha "📅" com os eventos daquele dia ("📅 Dia todo: Aniversário, 09:00–10:00 Reunião").

Ficam de fora os eventos cancelados e os convites que a pessoa recusou. Eventos repetidos vêm já expandidos pelo Android. Os horários seguem o fuso do celular; os de dia todo ficam no dia marcado em qualquer fuso.

## De onde vem e para onde vai

- Vem das contas que o celular já sincroniza (Google, Outlook, calendário local). O app não faz login em nada e não usa OAuth.
- Nada do calendário sai do celular. Os eventos não são gravados no banco do app nem vão no backup; só a configuração (ligada e quais calendários ficam de fora) vai.
- Quem lê é o plugin nativo `CalendarioPlugin.java`, pelo `CalendarContract`. A agenda nunca escreve. A escrita (`WRITE_CALENDAR`) é pedida só pela [rotina](rotina.md), e só no calendário "Rotina" que o app cria.

## Limites

- O resumo da manhã é montado quando o app agenda os avisos (ao abrir, ao voltar e a cada mudança). Um evento criado depois, sem o app ser aberto, só entra no resumo da próxima vez que ele abrir.
- O app lê duas semanas à frente, o mesmo período dos avisos agendados.
