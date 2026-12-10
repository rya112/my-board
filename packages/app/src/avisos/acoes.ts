import { descreverXp, somarDias, type XpDaConclusao } from '@my-board/core';
import type { Dados } from '../dados.ts';
import type { Tarefa } from '../tipos.ts';
import type { AcaoDeAviso } from './notificacoes.ts';

export interface ResultadoDaAcao {
  readonly texto: string;
  /** Volta ao que era antes; ausente quando nada mudou. */
  readonly desfazer?: () => Promise<void>;
  /**
   * Ação em lote: nada mudou ainda. A tela pergunta (`texto` traz a contagem) e só executa
   * se a pessoa tocar em `botao` (princípio 4 de docs/arquitetura.md).
   */
  readonly confirmar?: { readonly botao: string; executar(): Promise<ResultadoDaAcao> };
}

const RECORRENTE_NAO_ADIA = 'Tarefa que se repete não se adia: a de hoje fica para trás, sem problema, e a próxima aparece no dia dela.';

/** "Concluída: Estudar · +10 XP" (sem o XP, se ele está desligado). */
export function textoConcluida(titulo: string, xp: XpDaConclusao | null): string {
  return `Concluída: ${titulo}${xp ? ` · ${descreverXp(xp)}` : ''}`;
}

const titulos = (ts: readonly Tarefa[]) => ts.map((t) => `“${t.titulo}”`).join(', ');

/** Adia para `amanha` as que ainda estão abertas e vencendo até hoje, entre as perguntadas. */
async function adiarTodas(dados: Dados, perguntadas: readonly Tarefa[]): Promise<ResultadoDaAcao> {
  const hoje = await dados.hoje();
  const amanha = somarDias(hoje.dia, 1);
  const ids = new Set(hoje.abertas.map((t) => t.id));
  const adiar = perguntadas.filter((t) => ids.has(t.id));
  if (adiar.length === 0) return { texto: 'Essas tarefas já não estão em aberto.' };
  for (const t of adiar) await dados.adiar(t.id, amanha);
  return {
    texto: adiar.length === 1 ? `Adiada para amanhã: ${adiar[0]?.titulo}` : `${adiar.length} tarefas adiadas para amanhã.`,
    desfazer: async () => {
      for (const t of adiar) await dados.adiar(t.id, t.prazo ?? hoje.dia);
    },
  };
}

/**
 * Executa o botão de uma notificação. A notificação pode ser velha (de ontem, ou de antes de
 * a tarefa ser concluída no app): vale o que está no banco agora, e "amanhã" é o de hoje.
 */
export async function executarAcao(dados: Dados, acao: AcaoDeAviso): Promise<ResultadoDaAcao> {
  const hoje = await dados.hoje();
  const amanha = somarDias(hoje.dia, 1);

  if (acao.tipo === 'adiar-todas') {
    // Recorrentes não se adiam: a ocorrência de hoje que ficou sem fazer não acumula.
    const abertas = hoje.abertas.filter((t) => !t.recorrencia);
    if (abertas.length === 0) {
      return { texto: hoje.abertas.length > 0 ? RECORRENTE_NAO_ADIA : 'Nada em aberto para adiar.' };
    }
    return {
      texto:
        abertas.length === 1
          ? `Adiar ${titulos(abertas)} para amanhã?`
          : `Adiar ${abertas.length} tarefas para amanhã? ${titulos(abertas)}`,
      confirmar: { botao: abertas.length === 1 ? 'Adiar' : 'Adiar todas', executar: () => adiarTodas(dados, abertas) },
    };
  }

  const tarefa: Tarefa | undefined = [...hoje.abertas, ...hoje.proximas, ...hoje.semPrazo].find((t) => t.id === acao.tarefaId);
  if (!tarefa) return { texto: 'Essa tarefa já não está aberta.' };
  if (acao.tipo === 'concluir') {
    const xp = await dados.concluir(tarefa.id);
    return { texto: textoConcluida(tarefa.titulo, xp), desfazer: () => dados.reabrir(tarefa.id) };
  }
  if (tarefa.recorrencia) return { texto: RECORRENTE_NAO_ADIA };
  await dados.adiar(tarefa.id, amanha);
  const antes = tarefa.prazo;
  return {
    texto: `Adiada para amanhã: ${tarefa.titulo}`,
    desfazer: () => (antes === null ? dados.editar(tarefa.id, { prazo: null }) : dados.adiar(tarefa.id, antes)),
  };
}
