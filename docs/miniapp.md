# Mini App

A tela **Hoje** dentro do Telegram: ver o dia ajuda a realizar.

- **Anel de progresso:** feitas hoje sobre o planejado (feitas + abertas até hoje, atrasadas inclusive).
- **Listas:** atrasadas, de hoje e feitas hoje.
- **Concluir** com um toque no círculo (com vibração), **⏭ adiar** para amanhã e **editar** título e prazo tocando no título.
- **Tema** claro ou escuro, seguindo o do Telegram.
- **📲 Adicionar à tela inicial** (Telegram 8.0+), enquanto o atalho não existir.

Eventos da Agenda entram na linha do tempo com a #11.

## Ligar

O Mini App precisa do bot ligado (veja [telegram.md](telegram.md)): é o token dele que autentica cada pedido.

1. Deixe o app acessível por **HTTPS**, exigência do Telegram. O caminho testado é o Tailscale (`docker compose --profile tailscale up -d`, veja [operacao.md](operacao.md)): o endereço fica `https://my-board.<sua-tailnet>.ts.net/app/`, e o celular precisa estar com o Tailscale ligado. Alternativas ficam para a #10.
2. No `.env`:

   ```
   MYBOARD_MINIAPP_URL=https://my-board.<sua-tailnet>.ts.net/app/
   ```

3. `docker compose up -d`. Ao subir, o app configura o **botão de menu** do bot como "Hoje", que abre o Mini App. O resumo da manhã também passa a trazer o botão **📋 Abrir o My Board**.

Sem `MYBOARD_MINIAPP_URL`, o botão de menu volta a ser a lista de comandos.

## Segurança

- **Todo pedido é assinado pelo Telegram.** O Mini App manda o `initData` (cabeçalho `Authorization: tma …`), e o servidor confere:
  - a assinatura, um HMAC-SHA256 com o token do bot, [como o Telegram documenta](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app);
  - a idade (`auth_date` de no máximo 1 hora; depois disso, a tela pede para fechar e abrir de novo);
  - o usuário, que precisa estar em `TELEGRAM_ALLOWED_CHAT_IDS`.
- **Sem senha, cookie ou sessão** guardados no servidor.
- **O que a API aceita:** concluir, adiar e editar título e prazo de tarefas **abertas**. Corpo de no máximo 4 KB, validado campo a campo; campo desconhecido é recusado.
- **Política de conteúdo (CSP):** a página só carrega arquivos do próprio My Board e o script oficial do Telegram (`https://telegram.org/js/telegram-web-app.js`), que é a ponte com o app (tema, vibração, `initData`). Só o próprio My Board e o Telegram Web podem exibi-la num iframe.
- **Logs:** um acesso de usuário fora da lista é registrado sem o `initData`.

## Desenvolver

```bash
npm run build -w @my-board/miniapp   # gera packages/miniapp/dist, servido em /app/
```

Fora do Telegram, a tela só mostra "Abra o My Board pelo botão do bot no Telegram". Para testar no navegador, o script do Telegram aceita o `initData` no fragmento da URL: `/app/#tgWebAppData=<initData assinado>&tgWebAppVersion=8.0&tgWebAppPlatform=android`.
