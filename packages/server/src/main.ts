import { serve } from '@hono/node-server';
import { type Subprojeto, subprojetoAtivo } from '@my-board/core';
import { finance } from '@my-board/finance';
import { trip } from '@my-board/trip';
import { criarBot } from './bot/bot.ts';
import { COMANDOS } from './bot/mensagens.ts';
import { criarVigia } from './bot/vigia.ts';
import { lerConfig } from './config.ts';
import { criarBanco } from './db/cliente.ts';
import { criarApp } from './http.ts';
import { criarRepositorioTarefas } from './tarefas/repositorio.ts';

const config = lerConfig(process.env);
const banco = criarBanco(config.databaseUrl);
const tarefas = criarRepositorioTarefas(banco);

const subprojetos: readonly Subprojeto[] = [finance, trip];
const ativos = subprojetos.filter((s) => subprojetoAtivo(s, process.env)).map((s) => s.nome);

// Bot do Telegram por long polling: nenhuma porta aberta, nenhum webhook.
const bot = config.telegram
  ? criarBot({ token: config.telegram.token, chatsAutorizados: config.telegram.chatsAutorizados, tarefas, fuso: config.fuso })
  : null;
const vigia = bot
  ? criarVigia(bot.api, { aoFalhar: (e) => console.log(`Telegram sem resposta: ${e instanceof Error ? e.name : e}`) })
  : null;

const app = criarApp({ bancoPronto: banco.pronto, ...(vigia ? { botPronto: vigia.saudavel } : {}) });
const servidor = serve({ fetch: app.fetch, hostname: config.host, port: config.porta }, () => {
  console.log(
    `My Board em http://${config.host}:${config.porta} · subprojetos ativos: ${ativos.length > 0 ? ativos.join(', ') : 'nenhum'}`,
  );
});

if (bot && vigia) {
  try {
    await bot.api.setMyCommands([...COMANDOS]);
  } catch (erro) {
    console.error(`Não foi possível falar com o Telegram: ${erro instanceof Error ? erro.message : erro}. Confira TELEGRAM_BOT_TOKEN.`);
    process.exit(1);
  }
  vigia.iniciar();
  // start() só termina quando o bot para; um token inválido derruba o processo (e o Docker reinicia).
  bot
    .start({
      allowed_updates: ['message', 'callback_query'],
      onStart: (info) => console.log(`Bot @${info.username} ouvindo (long polling).`),
    })
    .catch((erro: unknown) => {
      console.error(`O bot parou: ${erro instanceof Error ? erro.message : erro}`);
      process.exit(1);
    });
} else {
  console.log('Bot do Telegram desligado (sem TELEGRAM_BOT_TOKEN).');
}

let encerrando = false;
async function encerrar(sinal: string) {
  if (encerrando) return;
  encerrando = true;
  console.log(`${sinal} recebido, encerrando.`);
  vigia?.parar();
  await bot?.stop();
  servidor.close();
  await banco.fechar();
  process.exit(0);
}
process.on('SIGTERM', () => void encerrar('SIGTERM'));
process.on('SIGINT', () => void encerrar('SIGINT'));
