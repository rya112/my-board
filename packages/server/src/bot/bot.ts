import { diaNoFuso, somarDias } from '@my-board/core';
import { Bot, type Context } from 'grammy';
import type { BotFullInfo } from 'grammy/types';
import type { RepositorioCapturas } from '../captura/repositorio.ts';
import { AVISOS, MAX_TEXTO_CAPTURA, type ServicoCaptura } from '../captura/servico.ts';
import type { RepositorioTarefas } from '../tarefas/repositorio.ts';
import {
  AJUDA,
  escapar,
  lerDadosBotao,
  lerDadosCaptura,
  type Modo,
  marcacao,
  type Tela,
  telaDoDia,
  telaIdeias,
  telaProposta,
  textoCriada,
} from './mensagens.ts';

export interface OpcoesBot {
  readonly token: string;
  /** Só estes chats são atendidos; o resto é ignorado em silêncio e registrado no log. */
  readonly chatsAutorizados: ReadonlySet<number>;
  readonly tarefas: RepositorioTarefas;
  readonly capturas: RepositorioCapturas;
  readonly captura: ServicoCaptura;
  readonly fuso: string;
  readonly agora?: () => Date;
  readonly log?: (mensagem: string) => void;
  /** Para testes: evita o getMe inicial. */
  readonly botInfo?: BotFullInfo;
}

function teclado(tela: Tela) {
  return tela.teclado.length === 0 ? undefined : marcacao(tela);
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

  bot.command('ideias', async (ctx) => {
    await ctx.reply(telaIdeias(await opcoes.capturas.ultimasIdeias(10)), { parse_mode: 'HTML' });
  });

  // Botões da captura (c|...). Vem antes do tratador geral, que só conhece f| e a|.
  bot.callbackQuery(/^c\|/, async (ctx) => {
    const botao = lerDadosCaptura(ctx.callbackQuery.data);
    const chatId = ctx.chat?.id;
    if (!botao || chatId === undefined) {
      await ctx.answerCallbackQuery({ text: 'Botão antigo ou inválido.' });
      return;
    }

    if (botao.acao === 's') {
      const r = await opcoes.capturas.confirmar(botao.id, chatId, agora());
      if (r.status === 'indisponivel') {
        await ctx.answerCallbackQuery({ text: 'Essa proposta já foi respondida.' });
        return;
      }
      if (r.status === 'expirada') {
        await ctx.answerCallbackQuery({ text: 'Proposta expirada.' });
        await ctx.editMessageText('⌛ Proposta expirada (mais de 1 hora). Mande a mensagem de novo.');
        return;
      }
      await ctx.answerCallbackQuery({ text: r.destino === 'ideia' ? 'Ideia guardada' : 'Criada' });
      await ctx.editMessageText(textoCriada(r.destino, r.proposta, hoje()), { parse_mode: 'HTML' });
      return;
    }

    const descartada = await opcoes.capturas.descartar(botao.id, chatId, agora());
    if (!descartada) {
      await ctx.answerCallbackQuery({ text: 'Essa proposta já foi respondida.' });
      return;
    }
    await ctx.answerCallbackQuery();
    if (botao.acao === 'n') {
      await ctx.editMessageText('✖️ Descartada. Nada foi gravado.');
      return;
    }
    // Editar: devolve o texto original para copiar, corrigir e mandar de novo.
    await ctx.editMessageText('✏️ Descartada. Corrija o texto abaixo e mande de novo.');
    await ctx.reply(`<code>${escapar(descartada.texto)}</code>`, {
      parse_mode: 'HTML',
      reply_markup: { force_reply: true, input_field_placeholder: 'Mensagem corrigida' },
    });
  });

  bot.on('callback_query:data', async (ctx) => {
    const botao = lerDadosBotao(ctx.callbackQuery.data);
    if (!botao) {
      await ctx.answerCallbackQuery({ text: 'Botão antigo ou inválido.' });
      return;
    }

    const { tarefas } = opcoes;
    const [tarefa, feito] =
      botao.acao === 'f'
        ? [await tarefas.concluir(botao.id), '✅']
        : botao.acao === 'a'
          ? [await tarefas.adiar(botao.id, somarDias(hoje(), 1)), '⏭']
          : [await tarefas.remover(botao.id), '🗑'];
    const sufixo = botao.acao === 'a' ? ': amanhã' : botao.acao === 'r' ? ': removida' : '';
    await ctx.answerCallbackQuery({ text: tarefa ? `${feito} ${tarefa.titulo}${sufixo}` : 'Essa tarefa já não está aberta.' });

    // Atualiza a própria mensagem para a lista refletir a mudança.
    const dia = hoje();
    const tela = telaDoDia(await opcoes.tarefas.doDia(dia), dia, botao.modo);
    await ctx.editMessageText(tela.texto, { parse_mode: 'HTML', reply_markup: marcacao(tela) });
  });

  bot.on('message:text', async (ctx) => {
    const texto = ctx.message.text.trim();
    if (texto.startsWith('/')) {
      await ctx.reply('Comando desconhecido. /ajuda mostra os comandos.');
      return;
    }
    if (texto.length > MAX_TEXTO_CAPTURA) {
      await ctx.reply(`Mensagem longa demais para virar tarefa (máximo de ${MAX_TEXTO_CAPTURA} caracteres).`);
      return;
    }
    // "digitando..." enquanto a IA pensa; se falhar, não importa.
    await ctx.replyWithChatAction('typing').catch(() => {});
    const pendente = await opcoes.captura.propor(ctx.chat.id, texto);
    const aviso = pendente.motivo && pendente.motivo !== 'sem-ia' ? AVISOS[pendente.motivo] : undefined;
    const tela = telaProposta(pendente.id, pendente.proposta, hoje(), aviso);
    const markup = teclado(tela);
    await ctx.reply(tela.texto, { parse_mode: 'HTML', ...(markup ? { reply_markup: markup } : {}) });
  });

  bot.catch((erro) => {
    // O texto das mensagens não vai para o log. Erros do Drizzle trazem os parâmetros da consulta
    // (títulos de tarefas) na mensagem, então fica só o tipo e a mensagem da causa (a do Postgres).
    const e = erro.error;
    const causa = e instanceof Error && e.cause instanceof Error ? `: ${e.cause.message}` : '';
    log(`Erro no bot (update ${erro.ctx.update.update_id}): ${e instanceof Error ? e.name : 'desconhecido'}${causa}`);
  });

  return bot;
}
