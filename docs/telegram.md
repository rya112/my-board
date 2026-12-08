# Bot do Telegram

O bot mostra as tarefas do dia, deixa concluir, adiar e criar tarefas pelo celular (inclusive escrevendo livremente) e manda um resumo de manhã e um check-in à noite. Ele roda dentro do app e busca as mensagens no Telegram (*long polling*): nenhuma porta é aberta e nenhum webhook é necessário.

| Comando | O que faz |
| --- | --- |
| `/hoje` | Tarefas que vencem até hoje (atrasadas primeiro), com botões ✅ concluir e ⏭ adiar para amanhã |
| `/feito` | A mesma lista, só com os botões de concluir |
| `/adiar` | A mesma lista, só com os botões de adiar |
| `/nova Pagar IPVA` | Cria uma tarefa para hoje, sem confirmação |
| `/ideias` | As 10 ideias guardadas mais recentes |
| *texto livre* | Vira uma proposta para confirmar (veja abaixo) |
| `/ajuda` | Lista os comandos |

A lista de comandos aparece no menu do Telegram sozinha: o app a registra ao subir. Com `MYBOARD_MINIAPP_URL` definido, o botão de menu vira **Hoje** e abre o Mini App ([miniapp.md](miniapp.md)).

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

## Avisos da manhã e da noite

Sem precisar pedir, o bot manda para cada chat autorizado:

- **07:00, resumo da manhã:** o que vence até hoje (atrasadas primeiro), em até 10 linhas. Com `MYBOARD_MINIAPP_URL` definido, traz o botão **📋 Abrir o My Board**. Eventos da Agenda (#11) e a missão da semana (#17) entram aqui quando existirem.
- **21:30, check-in da noite:** o que ficou aberto, com os botões **✅ feito**, **⏭ amanhã** e **🗑 remover**. Remover tira a tarefa das listas sem apagá-la do banco.

Horários, liga/desliga e férias ficam no `config/rotina.yaml` (copie de `config/rotina.example.yaml`):

```yaml
avisos:
  resumo_manha: "07:00"   # false desliga
  checkin_noite: "21:30"
ferias:
  - de: 2026-12-24
    ate: 2027-01-03
```

Depois de mudar o arquivo: `docker compose restart app`. Arquivo inválido impede o app de subir, e o log lista o que corrigir.

Cada aviso sai uma vez por dia e por chat, mesmo que o app reinicie. Se o app estiver fora do ar no horário, o aviso ainda sai se ele voltar em até 2 horas; depois disso, o daquele dia é pulado. Se o Telegram falhar, o app tenta de novo a cada 30 segundos dentro dessa janela.

## Captura por texto livre

Escreva como falaria: `pagar IPVA sexta`, `dentista amanhã às 14h`, `estudar spring ai toda segunda`, `ideia: vídeo sobre RAG em Java`. O bot responde com uma proposta, por exemplo:

> Criar a tarefa “Pagar IPVA” para sex 11/12?
> [✅ Sim] [✏️ Editar] [✖️ Não]

- **Nada é gravado antes do Sim.** A proposta vale por 1 hora; depois disso, mande de novo.
- **✏️ Editar** descarta a proposta e devolve o seu texto para corrigir e reenviar.
- **Tarefa** ganha prazo, esforço (P, M ou G) e, se for o caso, recorrência. **Evento** vira, por enquanto, uma tarefa no dia com a hora nas notas (a Agenda do Google chega com a #11). **Ideia** vai para a lista de `/ideias`.

### Com e sem IA

Sem `ANTHROPIC_API_KEY`, a proposta é simples: o texto inteiro vira uma tarefa para hoje. Com a chave, um modelo da Anthropic (padrão `claude-haiku-5-5`) interpreta datas, horários, recorrência, tipo e esforço.

Se a IA falhar (chave recusada, limite de uso, indisponibilidade, resposta inválida) ou o limite diário for atingido, o bot monta a proposta simples e avisa por quê. Ele nunca grava nada sozinho.

Para ligar:

1. Crie a chave no [Console da Anthropic](https://platform.claude.com/), de preferência num **workspace só para o My Board**, com um **limite de gasto** mensal baixo. Assim, uma chave vazada ou um erro não passam do teto.
2. No `.env`: `ANTHROPIC_API_KEY=sk-ant-...` e, se quiser, `MYBOARD_IA_LIMITE_DIARIO` (padrão 50 propostas a cada 24 h).
3. `docker compose up -d`. O log diz `Captura com IA (claude-haiku-5-5).`

**Custo:** cada mensagem livre é uma chamada curta (cerca de mil tokens de entrada, contando as instruções, e menos de cem de saída). Com o Haiku 5.5, dezenas de mensagens por dia custam centavos por mês; o limite diário é a trava contra surpresas.

## Segurança e privacidade

- **Só os chats da lista são atendidos.** Mensagens de outras pessoas são ignoradas sem resposta (para não confirmar que o bot existe) e registradas no log só com o chat ID.
- **O que passa pelo Telegram:** os títulos das tarefas e as datas, que precisam chegar ao seu celular. Nada mais do banco é enviado.
- **O que vai para a Anthropic (só com `ANTHROPIC_API_KEY`):** o texto de cada mensagem livre, a data de hoje e o fuso. Nada do banco: nem tarefas, nem ideias. Comandos como `/nova` não passam pela IA. Sem a chave, nada sai do servidor além do Telegram.
- **Logs:** o texto das mensagens não vai para o log; falhas da IA registram só o motivo e o status HTTP.
- **A chave da Anthropic é uma senha.** Mesmo cuidado do token: só no `.env`, só o contêiner do app a recebe.
- **O token é uma senha.** Fica só no `.env` (fora do git) e só o contêiner do app o recebe. Se vazar: `/revoke` no BotFather e o novo token no `.env`.
- **Um consumidor por bot.** O Telegram entrega as mensagens a um único processo por bot. Não use o mesmo token em outro lugar (o erro seria `409 Conflict`).

## Saúde

O app pergunta ao Telegram (`getMe`) a cada minuto. Se passar de 5 minutos sem resposta, `/api/pronto` responde 503 e o contêiner aparece como `unhealthy` em `docker compose ps`. Com um token inválido, o app não sobe e o log diz `Confira TELEGRAM_BOT_TOKEN`.

## Desligar

Apague ou comente `TELEGRAM_BOT_TOKEN` no `.env` e rode `docker compose up -d`.
