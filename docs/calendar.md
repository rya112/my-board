# Agenda

A tela Hoje e o resumo da manhã mostram os compromissos do calendário do próprio celular. O app só lê: não cria, não muda e não apaga eventos, e nem pede ao Android a permissão de escrever.

## Ligar

A agenda começa desligada. Em **📅 Agenda**, no rodapé da tela Hoje, toque em **Ligar agenda**; só então o Android pede a permissão "Agenda" (`READ_CALENDAR`).

Ligada, a mesma tela lista os calendários do celular, com a conta de cada um. Os desmarcados não aparecem no app. O app guarda os desmarcados, não os marcados: um calendário novo entra sozinho.

**Desligar agenda** para de ler na hora. A permissão continua dada até a pessoa tirá-la nas configurações do Android. Se ela for tirada com a agenda ligada, a tela Hoje avisa.

## O que aparece

- **Tela Hoje**: os eventos do dia, os de dia todo primeiro e depois pela hora.
- **Resumo da manhã** ([avisos](reminders.md)): uma linha "📅" com os eventos daquele dia.

Ficam de fora os eventos cancelados e os convites que a pessoa recusou. Eventos repetidos vêm já expandidos pelo Android. Os horários seguem o fuso do celular; os de dia todo ficam no dia marcado em qualquer fuso.

## De onde vem e para onde vai

- Vem das contas que o celular já sincroniza (Google, Outlook, calendário local), sem login no app.
- Nada do calendário sai do celular, e os eventos não são gravados pelo app.
- Quem lê é o `CalendarPlugin.java`, pelo `CalendarContract`.

As tarefas do Google não vêm no calendário do Android: veja [tarefas do Google](google-tasks.md).
