import { serve } from '@hono/node-server';
import { type Subprojeto, subprojetoAtivo } from '@my-board/core';
import { finance } from '@my-board/finance';
import { trip } from '@my-board/trip';
import { criarAgendador, criarRepositorioAvisos } from './avisos/agendador.ts';
import { lerRotina } from './avisos/rotina.ts';
import { criarBot } from './bot/bot.ts';
import { COMANDOS } from './bot/mensagens.ts';
import { criarVigia } from './bot/vigia.ts';
import { criarInterpretadorClaude } from './captura/interpretador.ts';
import { criarRepositorioCapturas } from './captura/repositorio.ts';
import { criarServicoCaptura } from './captura/servico.ts';
import { lerConfig } from './config.ts';
import { criarBanco } from './db/cliente.ts';
import { criarApp } from './http.ts';
import { criarRepositorioTarefas } from './tarefas/repositorio.ts';

const config = lerConfig(process.env);
// rotina.yaml inválido derruba a subida com a lista do que corrigir: melhor que avisos no horário errado.
const rotina = await lerRotina(config.rotina).catch((erro: unknown) => {
  console.error(`${erro instanceof Error ? erro.message : erro}\n(arquivo: ${config.rotina})`);
  process.exit(1);
});
const banco = criarBanco(config.databaseUrl);
const tarefas = criarRepositorioTarefas(banco);
const capturas = criarRepositorioCapturas(banco);
const captura = criarServicoCaptura({
  capturas,
  interpretador: config.ia ? criarInterpretadorClaude({ apiKey: config.ia.apiKey, modelo: config.ia.modelo }) : null,
  fuso: config.fuso,
  ...(config.ia ? { limiteDiario: config.ia.limiteDiario } : {}),
});

const subprojetos: readonly Subprojeto[] = [finance, trip];
const ativos = subprojetos.filter((s) => subprojetoAtivo(s, process.env)).map((s) => s.nome);

// Bot do Telegram por long polling: nenhuma porta aberta, nenhum webhook.
const bot = config.telegram
  ? criarBot({
      token: config.telegram.token,
      chatsAutorizados: config.telegram.chatsAutorizados,
      tarefas,
      capturas,
      captura,
      fuso: config.fuso,
    })
  : null;
const agendador =
  bot && config.telegram
    ? criarAgendador({
        api: bot.api,
        chats: [...config.telegram.chatsAutorizados],
        tarefas,
        avisos: criarRepositorioAvisos(banco),
        config: rotina.avisos,
        fuso: config.fuso,
        ...(config.miniAppUrl ? { miniAppUrl: config.miniAppUrl } : {}),
      })
    : null;
const vigia = bot
  ? criarVigia(bot.api, { aoFalhar: (e) => console.log(`Telegram sem resposta: ${e instanceof Error ? e.name : e}`) })
  : null;

const app = criarApp({
  bancoPronto: banco.pronto,
  ...(vigia ? { botPronto: vigia.saudavel } : {}),
  // O Mini App autentica pelo token do bot: sem bot, sem Mini App.
  ...(config.telegram
    ? { miniApp: { token: config.telegram.token, autorizados: config.telegram.chatsAutorizados, tarefas, fuso: config.fuso } }
    : {}),
});
const servidor = serve({ fetch: app.fetch, hostname: config.host, port: config.porta }, () => {
  console.log(
    `My Board em http://${config.host}:${config.porta} · subprojetos ativos: ${ativos.length > 0 ? ativos.join(', ') : 'nenhum'}`,
  );
});

if (bot && vigia) {
  try {
    await bot.api.setMyCommands([...COMANDOS]);
    // Botão de menu do bot: abre o Mini App (ou volta à lista de comandos, sem endereço).
    await bot.api.setChatMenuButton({
      menu_button: config.miniAppUrl ? { type: 'web_app', text: 'Hoje', web_app: { url: config.miniAppUrl } } : { type: 'commands' },
    });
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
  console.log(config.ia ? `Captura com IA (${config.ia.modelo}).` : 'Captura sem IA (sem ANTHROPIC_API_KEY).');
  agendador?.iniciar();
  const { resumoManha, checkinNoite, ferias } = rotina.avisos;
  console.log(
    `Avisos (${rotina.doArquivo ? 'rotina.yaml' : 'padrão, sem rotina.yaml'}): manhã ${resumoManha ?? 'desligado'}, noite ${checkinNoite ?? 'desligado'}, ${ferias.length} período(s) de férias.`,
  );
} else {
  console.log('Bot do Telegram desligado (sem TELEGRAM_BOT_TOKEN).');
}

let encerrando = false;
async function encerrar(sinal: string) {
  if (encerrando) return;
  encerrando = true;
  console.log(`${sinal} recebido, encerrando.`);
  vigia?.parar();
  agendador?.parar();
  await bot?.stop();
  servidor.close();
  await banco.fechar();
  process.exit(0);
}
process.on('SIGTERM', () => void encerrar('SIGTERM'));
process.on('SIGINT', () => void encerrar('SIGINT'));
