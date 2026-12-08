import { diaCurto } from '@my-board/core';
import type { Dia, TarefaResumo } from '../tarefas/repositorio.ts';

/** Qual lista está na tela: hoje (concluir e adiar), só concluir ou só adiar. */
export type Modo = 'h' | 'f' | 'a';

export interface Botao {
  readonly texto: string;
  readonly dados: string;
}

export interface Tela {
  readonly texto: string;
  readonly teclado: Botao[][];
}

/** Máximo de tarefas com botão; o Telegram fica ilegível com teclados muito longos. */
export const MAX_BOTOES = 10;

export function escapar(texto: string): string {
  return texto.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function encurtar(texto: string, max: number): string {
  return texto.length <= max ? texto : `${texto.slice(0, max - 1)}…`;
}

const TITULOS: Record<Modo, string> = { h: 'Hoje', f: 'Marcar como feita', a: 'Adiar para amanhã' };

/** Dados do botão: ação|modo|id. Cabe nos 64 bytes que o Telegram permite. */
export function dadosBotao(acao: 'f' | 'a', modo: Modo, id: string): string {
  return `${acao}|${modo}|${id}`;
}

export function lerDadosBotao(dados: string): { acao: 'f' | 'a'; modo: Modo; id: string } | null {
  const [acao, modo, id, ...resto] = dados.split('|');
  if (resto.length > 0 || !id) return null;
  if (acao !== 'f' && acao !== 'a') return null;
  if (modo !== 'h' && modo !== 'f' && modo !== 'a') return null;
  return { acao, modo, id };
}

function linha(tarefa: TarefaResumo, hoje: string): string {
  const atraso = tarefa.prazo && tarefa.prazo < hoje ? ` <i>(${diaCurto(tarefa.prazo)})</i>` : '';
  return `• ${escapar(tarefa.titulo)}${atraso}`;
}

export function telaDoDia(dia: Dia, hoje: string, modo: Modo): Tela {
  const cabecalho = `<b>${TITULOS[modo]} · ${diaCurto(hoje)}</b>`;
  const rodape = dia.semPrazo > 0 ? `\n\n<i>Sem prazo: ${dia.semPrazo}</i>` : '';

  if (dia.tarefas.length === 0) {
    return { texto: `${cabecalho}\n\nNada pendente para hoje. ✨${rodape}`, teclado: [] };
  }

  const atrasadas = dia.tarefas.filter((t) => t.prazo !== null && t.prazo < hoje);
  const deHoje = dia.tarefas.filter((t) => t.prazo === hoje);
  const blocos: string[] = [];
  if (atrasadas.length > 0) blocos.push(`⚠️ <b>Atrasadas</b>\n${atrasadas.map((t) => linha(t, hoje)).join('\n')}`);
  if (deHoje.length > 0) blocos.push(`📌 <b>Hoje</b>\n${deHoje.map((t) => linha(t, hoje)).join('\n')}`);

  const comBotao = dia.tarefas.slice(0, MAX_BOTOES);
  const teclado = comBotao.map((t) => {
    const nome = encurtar(t.titulo, 28);
    const linhaBotoes: Botao[] = [];
    if (modo !== 'a') linhaBotoes.push({ texto: `✅ ${nome}`, dados: dadosBotao('f', modo, t.id) });
    if (modo !== 'f') linhaBotoes.push({ texto: modo === 'a' ? `⏭ ${nome}` : '⏭ amanhã', dados: dadosBotao('a', modo, t.id) });
    return linhaBotoes;
  });
  const mais = dia.tarefas.length > MAX_BOTOES ? `\n\n<i>+${dia.tarefas.length - MAX_BOTOES} sem botão</i>` : '';

  return { texto: `${cabecalho}\n\n${blocos.join('\n\n')}${mais}${rodape}`, teclado };
}

export const AJUDA = [
  '<b>My Board</b>',
  '',
  '/hoje · o que vence até hoje, com botões para concluir e adiar',
  '/feito · marcar tarefas como feitas',
  '/adiar · passar tarefas para amanhã',
  '/nova <i>título</i> · criar uma tarefa para hoje',
  '/ajuda · esta mensagem',
].join('\n');

export const COMANDOS = [
  { command: 'hoje', description: 'O que vence até hoje' },
  { command: 'feito', description: 'Marcar tarefas como feitas' },
  { command: 'adiar', description: 'Passar tarefas para amanhã' },
  { command: 'nova', description: 'Criar uma tarefa para hoje' },
  { command: 'ajuda', description: 'Comandos do bot' },
] as const;
