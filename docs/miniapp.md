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

1. Deixe o app acessível por **HTTPS**, exigência do Telegram. O caminho previsto é o Tailscale (`docker compose --profile tailscale up -d`, veja [operacao.md](operacao.md)): o endereço fica `https://my-board.<sua-tailnet>.ts.net/app/`, e o aparelho precisa estar com o Tailscale ligado. A validação nos aparelhos está em [Testar nos aparelhos](#testar-nos-aparelhos-10).
2. No `.env`:

   ```
   MYBOARD_MINIAPP_URL=https://my-board.<sua-tailnet>.ts.net/app/
   ```

3. `docker compose up -d`. Ao subir, o app configura o **botão de menu** do bot como "Hoje", que abre o Mini App. O resumo da manhã também passa a trazer o botão **📋 Abrir o My Board**.

Sem `MYBOARD_MINIAPP_URL`, o botão de menu volta a ser a lista de comandos.

## Testar nos aparelhos (#10)

A ideia: o Mini App abre no WebView do próprio aparelho, então basta o aparelho estar na tailnet. Nada fica público. Este roteiro confirma isso em cada Telegram.

### Preparar (uma vez)

1. No [painel do Tailscale](https://login.tailscale.com/admin/dns), ative **MagicDNS** e **HTTPS Certificates** (sem eles, o endereço `*.ts.net` não tem certificado).
2. No servidor: `TS_AUTHKEY` no `.env` e `docker compose --profile tailscale up -d`.
3. Num aparelho da tailnet, abra `https://my-board.<sua-tailnet>.ts.net/api/saude` no navegador: deve responder `{"ok":true}` com cadeado válido. A primeira vez pode levar alguns segundos, enquanto o certificado é emitido.
4. No `.env`: `MYBOARD_MINIAPP_URL=https://my-board.<sua-tailnet>.ts.net/app/` e `docker compose up -d`. O log mostra o bot subindo, e o botão de menu do bot vira **Hoje**.

### Em cada aparelho

Com o Tailscale **ligado**:

- [ ] O botão **Hoje** abre a tela, com as tarefas e o tema do Telegram.
- [ ] Concluir vibra (só celular) e o anel avança; ⏭ e a edição funcionam.
- [ ] O botão **📋 Abrir o My Board** do resumo da manhã também abre (para testar sem esperar as 07:00, mude o horário no `rotina.yaml` e reinicie o app).
- [ ] Anote o rodapé da tela (plataforma e versão da WebApp).

Com o Tailscale **desligado**:

- [ ] O que aparece ao tocar em **Hoje**: tela de erro do Telegram, página em branco ou carregamento sem fim?
- [ ] O bot continua funcionando normalmente (ele não depende do Tailscale).

| Aparelho | Telegram | Abre com Tailscale | Sem Tailscale | Rodapé | Observações |
| --- | --- | --- | --- | --- | --- |
| Android | app oficial | | | | |
| iOS | app oficial | | | | |
| Windows/macOS | Telegram Desktop | | | | |
| Navegador | web.telegram.org | | | | |

### Se não abrir

- **Página não carrega com o Tailscale ligado:** o navegador do aparelho abre o `/api/saude`? Se não, é rede ou DNS. No Android, um **DNS privado** (Configurações → Rede) pode impedir o MagicDNS; teste com ele em "Automático".
- **Tela "Abra o My Board pelo botão do bot":** o Telegram não passou o `initData`. Confira se abriu pelo botão **Hoje** ou pelo botão do resumo, e não por um link.
- **"Este Telegram não tem acesso":** o usuário não está em `TELEGRAM_ALLOWED_CHAT_IDS`.
- **"A sessão expirou":** o Mini App ficou aberto mais de 1 hora; feche e abra de novo.

### Se a opção A não servir

**Opção B:** um Cloudflare Tunnel publicando só `/app` e `/api`, com uma regra no WAF bloqueando o resto. A API já recusa tudo sem `initData` válido, mas o endereço passa a ser público. Só seguimos por aqui se algum aparelho importante não funcionar com a opção A.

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
