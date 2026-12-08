import { diaNoFuso, somarDias } from '@my-board/core';
import { Bot, type Context, InlineKeyboard } from 'grammy';
import type { BotFullInfo } from 'grammy/types';
import type { RepositorioTarefas } from '../tarefas/repositorio.ts';
import { AJUDA, lerDadosBotao, type Modo, type Tela, telaDoDia } from './mensagens.ts';

export interface OpcoesBot {
  readonly token: string;
  /** Só estes chats são atendidos; o resto é ignorado em silêncio e registrado no log. */
  readonly chatsAutorizados: ReadonlySet<number>;
  readonly tarefas: RepositorioTarefas;
  readonly fuso: string;
  readonly agora?: () => Date;
  readonly log?: (mensagem: string) => void;
  /** Para testes: evita o getMe inicial. */
  readonly botInfo?: BotFullInfo;
}

function teclado(tela: Tela): InlineKeyboard | undefined {
  if (tela.teclado.length === 0) return undefined;
  return InlineKeyboard.from(tela.teclado.map((linha) => linha.map((b) => InlineKeyboard.text(b.texto, b.dados))));
}

export function criarBot(opcoes: OpcoesBot): Bot {
  const agora = opcoes.agora ?? (() => new Date());
  const log = opcoes.log ?? console.log;
  const hoje = () => diaNoFuso(agora(), opcoes.fuso);
  const bot = new Bot(opcoes.token, opcoes.botInfo ? { botInfo: opcoes.botInfo } : {});

  // Lista de chats autorizados. Não responde a quem não está nela, para não confirmar que o bot existe.
  bot.use(async (ctx, proximo) => {
    const chat = ctx.chat?.id;
    if (chat !== undefined && opcoes.chatsAutorizados.has(chat)) return proximo();
    log(`Mensagem de um chat não autorizado (id ${chat ?? 'desconhecido'}), ignorada.`);
  });

  async function mostrarDia(ctx: Context, modo: Modo) {
    const dia = hoje();
    const tela = telaDoDia(await opcoes.tarefas.doDia(dia), dia, modo);
    const markup = teclado(tela);
    await ctx.reply(tela.texto, { parse_mode: 'HTML', ...(markup ? { reply_markup: markup } : {}) });
  }

  bot.command(['start', 'ajuda'], (ctx) => ctx.reply(AJUDA, { parse_mode: 'HTML' }));
  bot.command('hoje', (ctx) => mostrarDia(ctx, 'h'));
  bot.command('feito', (ctx) => mostrarDia(ctx, 'f'));
  bot.command('adiar', (ctx) => mostrarDia(ctx, 'a'));

  bot.command('nova', async (ctx) => {
    const titulo = ctx.match.trim();
    if (!titulo) {
      await ctx.reply('Escreva o título depois do comando, por exemplo: /nova Pagar IPVA');
      return;
    }
    const tarefa = await opcoes.tarefas.criar({ titulo, prazo: hoje(), origem: 'bot' });
    await ctx.reply(`Criada para hoje: ${tarefa.titulo}`);
  });

  bot.on('callback_query:data', async (ctx) => {
    const botao = lerDadosBotao(ctx.callbackQuery.data);
    if (!botao) {
      await ctx.answerCallbackQuery({ text: 'Botão antigo ou inválido.' });
      return;
    }

    const tarefa =
      botao.acao === 'f' ? await opcoes.tarefas.concluir(botao.id) : await opcoes.tarefas.adiar(botao.id, somarDias(hoje(), 1));
    const aviso = !tarefa ? 'Essa tarefa já não está aberta.' : botao.acao === 'f' ? `✅ ${tarefa.titulo}` : `⏭ ${tarefa.titulo}: amanhã`;
    await ctx.answerCallbackQuery({ text: aviso });

    // Atualiza a própria mensagem para a lista refletir a mudança.
    const dia = hoje();
    const tela = telaDoDia(await opcoes.tarefas.doDia(dia), dia, botao.modo);
    await ctx.editMessageText(tela.texto, { parse_mode: 'HTML', reply_markup: teclado(tela) ?? new InlineKeyboard() });
  });

  bot.on('message:text', (ctx) =>
    ctx.reply('Para criar uma tarefa, use /nova seguido do título. A captura por texto livre chega em breve. /ajuda mostra os comandos.'),
  );

  bot.catch((erro) => {
    // O texto das mensagens não vai para o log. Erros do Drizzle trazem os parâmetros da consulta
    // (títulos de tarefas) na mensagem, então fica só o tipo e a mensagem da causa (a do Postgres).
    const e = erro.error;
    const causa = e instanceof Error && e.cause instanceof Error ? `: ${e.cause.message}` : '';
    log(`Erro no bot (update ${erro.ctx.update.update_id}): ${e instanceof Error ? e.name : 'desconhecido'}${causa}`);
  });

  return bot;
}
