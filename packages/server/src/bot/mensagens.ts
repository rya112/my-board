import { descreverProposta, diaCurto, type Proposta } from '@my-board/core';
import type { InlineKeyboardButton, InlineKeyboardMarkup } from 'grammy/types';
import type { Dia, TarefaResumo } from '../tarefas/repositorio.ts';

/** Qual lista está na tela: hoje (concluir e adiar), só concluir, só adiar ou o check-in da noite. */
export type Modo = 'h' | 'f' | 'a' | 'n';

/** Ação de um botão de tarefa: concluir, adiar para amanhã ou remover. */
export type AcaoTarefa = 'f' | 'a' | 'r';

/** Botão com dados (volta para o bot) ou que abre o Mini App. */
export type Botao = { readonly texto: string; readonly dados: string } | { readonly texto: string; readonly webApp: string };

export interface Tela {
  readonly texto: string;
  readonly teclado: Botao[][];
}

/** Máximo de tarefas com botão; o Telegram fica ilegível com teclados muito longos. */
export const MAX_BOTOES = 10;

/** O resumo da manhã cabe em 10 linhas (pedido da #8): no máximo estas tarefas listadas. */
export const MAX_LINHAS_MANHA = 5;

export function escapar(texto: string): string {
  return texto.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function encurtar(texto: string, max: number): string {
  return texto.length <= max ? texto : `${texto.slice(0, max - 1)}…`;
}

/** O teclado no formato da API do Telegram (vazio remove os botões ao editar). */
export function marcacao(tela: Tela): InlineKeyboardMarkup {
  return {
    inline_keyboard: tela.teclado.map((linha) =>
      linha.map(
        (b): InlineKeyboardButton =>
          'webApp' in b ? { text: b.texto, web_app: { url: b.webApp } } : { text: b.texto, callback_data: b.dados },
      ),
    ),
  };
}

const TITULOS: Record<Modo, string> = { h: 'Hoje', f: 'Marcar como feita', a: 'Adiar para amanhã', n: '🌙 Check-in da noite' };

const MODOS: readonly string[] = ['h', 'f', 'a', 'n'] satisfies Modo[];
const ACOES: readonly string[] = ['f', 'a', 'r'] satisfies AcaoTarefa[];

/** Dados do botão: ação|modo|id. Cabe nos 64 bytes que o Telegram permite. */
export function dadosBotao(acao: AcaoTarefa, modo: Modo, id: string): string {
  return `${acao}|${modo}|${id}`;
}

export function lerDadosBotao(dados: string): { acao: AcaoTarefa; modo: Modo; id: string } | null {
  const [acao, modo, id, ...resto] = dados.split('|');
  if (resto.length > 0 || !id || !acao || !modo) return null;
  if (!ACOES.includes(acao) || !MODOS.includes(modo)) return null;
  return { acao: acao as AcaoTarefa, modo: modo as Modo, id };
}

function linha(tarefa: TarefaResumo, hoje: string): string {
  const atraso = tarefa.prazo && tarefa.prazo < hoje ? ` <i>(${diaCurto(tarefa.prazo)})</i>` : '';
  return `• ${escapar(tarefa.titulo)}${atraso}`;
}

function botoesDaTarefa(t: TarefaResumo, modo: Modo): Botao[] {
  const nome = encurtar(t.titulo, 28);
  switch (modo) {
    case 'f':
      return [{ texto: `✅ ${nome}`, dados: dadosBotao('f', modo, t.id) }];
    case 'a':
      return [{ texto: `⏭ ${nome}`, dados: dadosBotao('a', modo, t.id) }];
    case 'h':
      return [
        { texto: `✅ ${nome}`, dados: dadosBotao('f', modo, t.id) },
        { texto: '⏭ amanhã', dados: dadosBotao('a', modo, t.id) },
      ];
    case 'n':
      return [
        { texto: `✅ ${encurtar(t.titulo, 22)}`, dados: dadosBotao('f', modo, t.id) },
        { texto: '⏭ amanhã', dados: dadosBotao('a', modo, t.id) },
        { texto: '🗑', dados: dadosBotao('r', modo, t.id) },
      ];
  }
}

export function telaDoDia(dia: Dia, hoje: string, modo: Modo): Tela {
  const cabecalho = `<b>${TITULOS[modo]} · ${diaCurto(hoje)}</b>`;
  const rodape = dia.semPrazo > 0 ? `\n\n<i>Sem prazo: ${dia.semPrazo}</i>` : '';

  if (dia.tarefas.length === 0) {
    const vazio = modo === 'n' ? 'Tudo resolvido por hoje. 🎉' : 'Nada pendente para hoje. ✨';
    return { texto: `${cabecalho}\n\n${vazio}${rodape}`, teclado: [] };
  }

  const atrasadas = dia.tarefas.filter((t) => t.prazo !== null && t.prazo < hoje);
  const deHoje = dia.tarefas.filter((t) => t.prazo === hoje);
  const blocos: string[] = [];
  if (modo === 'n') blocos.push('Ficou em aberto. Feito, amanhã ou remover?');
  if (atrasadas.length > 0) blocos.push(`⚠️ <b>Atrasadas</b>\n${atrasadas.map((t) => linha(t, hoje)).join('\n')}`);
  if (deHoje.length > 0) blocos.push(`📌 <b>Hoje</b>\n${deHoje.map((t) => linha(t, hoje)).join('\n')}`);

  const teclado = dia.tarefas.slice(0, MAX_BOTOES).map((t) => botoesDaTarefa(t, modo));
  const mais = dia.tarefas.length > MAX_BOTOES ? `\n\n<i>+${dia.tarefas.length - MAX_BOTOES} sem botão</i>` : '';

  return { texto: `${cabecalho}\n\n${blocos.join('\n\n')}${mais}${rodape}`, teclado };
}

/**
 * Resumo da manhã: até 10 linhas, só para ler. Concluir e adiar ficam no /hoje
 * e no Mini App. Eventos da Agenda (#11) e a missão da semana (#17) entram quando existirem.
 */
export function telaManha(dia: Dia, hoje: string, miniAppUrl?: string): Tela {
  const linhas = [`<b>☀️ Bom dia · ${diaCurto(hoje)}</b>`, ''];
  if (dia.tarefas.length === 0) {
    linhas.push('Nada vence hoje. ✨');
  } else {
    const atrasadas = dia.tarefas.filter((t) => t.prazo !== null && t.prazo < hoje).length;
    linhas.push(
      atrasadas > 0
        ? `${dia.tarefas.length} para hoje, ${atrasadas} atrasada${atrasadas > 1 ? 's' : ''}:`
        : `${dia.tarefas.length} para hoje:`,
    );
    linhas.push(...dia.tarefas.slice(0, MAX_LINHAS_MANHA).map((t) => linha(t, hoje)));
    const resto = dia.tarefas.length - MAX_LINHAS_MANHA;
    if (resto > 0) linhas.push(`<i>+${resto} no /hoje</i>`);
  }
  if (dia.semPrazo > 0) linhas.push(`<i>Sem prazo: ${dia.semPrazo}</i>`);
  return {
    texto: linhas.join('\n'),
    teclado: miniAppUrl ? [[{ texto: '📋 Abrir o My Board', webApp: miniAppUrl }]] : [],
  };
}

export const AJUDA = [
  '<b>My Board</b>',
  '',
  '/hoje · o que vence até hoje, com botões para concluir e adiar',
  '/feito · marcar tarefas como feitas',
  '/adiar · passar tarefas para amanhã',
  '/nova <i>título</i> · criar uma tarefa para hoje',
  '/ideias · as últimas ideias guardadas',
  '/ajuda · esta mensagem',
  '',
  'Ou escreva livremente, como “pagar IPVA sexta” ou “ideia: vídeo sobre RAG”: eu monto uma proposta e só gravo depois do seu “Sim”.',
].join('\n');

export const COMANDOS = [
  { command: 'hoje', description: 'O que vence até hoje' },
  { command: 'feito', description: 'Marcar tarefas como feitas' },
  { command: 'adiar', description: 'Passar tarefas para amanhã' },
  { command: 'nova', description: 'Criar uma tarefa para hoje' },
  { command: 'ideias', description: 'Últimas ideias guardadas' },
  { command: 'ajuda', description: 'Comandos do bot' },
] as const;

/** Botões da captura: c|s (sim), c|n (não), c|e (editar) e o id da captura. */
export type AcaoCaptura = 's' | 'n' | 'e';

export function dadosCaptura(acao: AcaoCaptura, id: string): string {
  return `c|${acao}|${id}`;
}

export function lerDadosCaptura(dados: string): { acao: AcaoCaptura; id: string } | null {
  const [prefixo, acao, id, ...resto] = dados.split('|');
  if (prefixo !== 'c' || resto.length > 0 || !id) return null;
  if (acao !== 's' && acao !== 'n' && acao !== 'e') return null;
  return { acao, id };
}

export function telaProposta(id: string, proposta: Proposta, hoje: string, aviso?: string): Tela {
  const avisoHtml = aviso ? `\n\n<i>${escapar(aviso)}</i>` : '';
  return {
    texto: `${escapar(descreverProposta(proposta, hoje))}${avisoHtml}`,
    teclado: [
      [
        { texto: '✅ Sim', dados: dadosCaptura('s', id) },
        { texto: '✏️ Editar', dados: dadosCaptura('e', id) },
        { texto: '✖️ Não', dados: dadosCaptura('n', id) },
      ],
    ],
  };
}

/** Texto que substitui a proposta depois do “Sim”. */
export function textoCriada(destino: 'tarefa' | 'ideia', proposta: Proposta, hoje: string): string {
  if (destino === 'ideia') return `💡 Ideia guardada: ${escapar(proposta.titulo)}`;
  // A descrição é uma pergunta ("Criar a tarefa “X” para sex 11/12?"): vira afirmação.
  const descricao = descreverProposta(proposta, hoje)
    .replace(/^Criar a tarefa /, '')
    .replace(/^Anotar o evento /, '')
    .replace(/\?$/, '');
  return `✅ ${proposta.tipo === 'evento' ? 'Evento anotado' : 'Tarefa criada'}: ${escapar(descricao)}`;
}

export function telaIdeias(lista: readonly { texto: string }[]): string {
  if (lista.length === 0) return 'Nenhuma ideia guardada ainda. Escreva, por exemplo, “ideia: vídeo sobre RAG em Java”.';
  return `<b>Últimas ideias</b>\n\n${lista.map((i) => `💡 ${escapar(i.texto)}`).join('\n')}`;
}
