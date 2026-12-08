# Bot do Telegram

O bot mostra as tarefas do dia e deixa concluir, adiar e criar tarefas pelo celular. Ele roda dentro do app e busca as mensagens no Telegram (*long polling*): nenhuma porta é aberta e nenhum webhook é necessário.

| Comando | O que faz |
| --- | --- |
| `/hoje` | Tarefas que vencem até hoje (atrasadas primeiro), com botões ✅ concluir e ⏭ adiar para amanhã |
| `/feito` | A mesma lista, só com os botões de concluir |
| `/adiar` | A mesma lista, só com os botões de adiar |
| `/nova Pagar IPVA` | Cria uma tarefa para hoje |
| `/ajuda` | Lista os comandos |

A lista de comandos aparece no menu do Telegram sozinha: o app a registra ao subir.

## Ligar

1. No Telegram, abra o **@BotFather**, envie `/newbot` e escolha um nome (ex.: My Board) e um usuário terminado em `bot`. Guarde o **token** no cofre de senhas.
2. Ainda no BotFather:
   - `/setjoingroups` → escolha o bot → **Disable** (o bot não entra em grupos);
   - `/setprivacy` → escolha o bot → **Enable**.
3. Descubra o seu chat ID: coloque o token no `.env` com `TELEGRAM_ALLOWED_CHAT_IDS=0`, suba o app, mande `/hoje` para o bot e rode `docker compose logs app`. Aparece `Mensagem de um chat não autorizado (id 123456789), ignorada.`; esse número é o seu chat ID.
4. No `.env`:

   ```
   TELEGRAM_BOT_TOKEN=123456789:AAH...
   TELEGRAM_ALLOWED_CHAT_IDS=123456789
   ```

   Vários chats, separados por vírgula. Com o token definido e a lista vazia, o app se recusa a subir.
5. `docker compose up -d` e mande `/ajuda` para o bot.

## Segurança e privacidade

- **Só os chats da lista são atendidos.** Mensagens de outras pessoas são ignoradas sem resposta (para não confirmar que o bot existe) e registradas no log só com o chat ID.
- **O que passa pelo Telegram:** os títulos das tarefas e as datas, que precisam chegar ao seu celular. Nada mais do banco é enviado.
- **Logs:** o texto das mensagens não vai para o log.
- **O token é uma senha.** Fica só no `.env` (fora do git) e só o contêiner do app o recebe. Se vazar: `/revoke` no BotFather e o novo token no `.env`.
- **Um consumidor por bot.** O Telegram entrega as mensagens a um único processo por bot. Não use o mesmo token em outro lugar (o erro seria `409 Conflict`).

## Saúde

O app pergunta ao Telegram (`getMe`) a cada minuto. Se passar de 5 minutos sem resposta, `/api/pronto` responde 503 e o contêiner aparece como `unhealthy` em `docker compose ps`. Com um token inválido, o app não sobe e o log diz `Confira TELEGRAM_BOT_TOKEN`.

## Desligar

Apague ou comente `TELEGRAM_BOT_TOKEN` no `.env` e rode `docker compose up -d`.
