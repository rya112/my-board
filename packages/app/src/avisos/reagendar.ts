import { type AvisoPlanejado, type EventoAgenda, horaNoFuso, planejarAvisos } from '@my-board/core';
import type { Dados } from '../dados.ts';
import type { Permissao } from './aparelho.ts';

/** O que o reagendamento usa do aparelho (no teste, um falso). */
export interface Agenda {
  permissao(): Promise<Permissao>;
  agendar(plano: readonly AvisoPlanejado[]): Promise<void>;
}

/**
 * Refaz o plano a partir do banco e troca o que está agendado. Desligados ou sem permissão,
 * desarma tudo. Devolve quantos avisos ficaram agendados. `eventos` traz a agenda do aparelho
 * (#11) a partir de um dia, para o resumo da manhã; sem ela, o resumo só fala das tarefas.
 * `semana` planeja o aviso de domingo da semana cumprida (#15).
 */
export async function reagendar(
  dados: Dados,
  agenda: Agenda,
  agora: Date,
  fuso: string,
  eventos: (dia: string) => Promise<readonly EventoAgenda[]> = async () => [],
  semana: (hoje: string, agora: Date, fuso: string) => Promise<AvisoPlanejado | null> = async () => null,
): Promise<number> {
  const config = await dados.avisos();
  if (!config.ligados || (await agenda.permissao()) !== 'concedida') {
    await agenda.agendar([]);
    return 0;
  }
  const hoje = await dados.hoje();
  const doCalendario = await eventos(hoje.dia);
  const plano = planejarAvisos({
    config,
    hoje: hoje.dia,
    agora: horaNoFuso(agora, fuso),
    tarefas: [...hoje.abertas, ...hoje.proximas, ...hoje.semPrazo],
    recorrentes: hoje.recorrentes,
    eventos: doCalendario,
    fuso,
  });
  const domingo = await semana(hoje.dia, agora, fuso);
  const tudo = domingo ? [...plano, domingo] : plano;
  await agenda.agendar(tudo);
  return tudo.length;
}

/**
 * Junta disparos seguidos: enquanto um roda, os pedidos que chegam viram uma só rodada depois.
 * Erros vão para `falhou`, sem derrubar quem disparou.
 */
export function coalescer(tarefa: () => Promise<unknown>, falhou: (e: unknown) => void = () => {}): () => Promise<void> {
  let rodando: Promise<void> | null = null;
  let deNovo = false;
  const disparar = (): Promise<void> => {
    if (rodando) {
      deNovo = true;
      return rodando;
    }
    rodando = (async () => {
      try {
        do {
          deNovo = false;
          try {
            await tarefa();
          } catch (e) {
            falhou(e);
          }
        } while (deNovo);
      } finally {
        rodando = null;
      }
    })();
    return rodando;
  };
  return disparar;
}

const MUDAM_TAREFAS = [
  'criar',
  'concluir',
  'adiar',
  'editar',
  'remover',
  'reabrir',
  'confirmar',
  'salvarAvisos',
  'salvarConfigAgenda',
  'salvarConfigSemana',
  // As missões pendentes entram no aviso de domingo (#17).
  'salvarMissoes',
  'marcarMissao',
  'desmarcarMissao',
  'restaurar',
] as const;

/** O que muda a rotina no calendário (#12): os blocos, as férias, a agenda (eventos "Férias") e o backup. */
export const MUDAM_ROTINA = ['salvarConfigRotina', 'salvarAvisos', 'salvarConfigAgenda', 'restaurar'] as const;

type Mudanca = (typeof MUDAM_TAREFAS)[number] | (typeof MUDAM_ROTINA)[number];

/**
 * Os mesmos dados, mas cada mudança em `nomes` (por padrão, tarefas e avisos) dispara
 * `disparar` (sem esperar).
 */
export function comReagendamento(dados: Dados, disparar: () => void, nomes: readonly Mudanca[] = MUDAM_TAREFAS): Dados {
  const embrulhado: Dados = { ...dados };
  for (const nome of nomes) {
    const original = dados[nome] as (...args: unknown[]) => Promise<unknown>;
    (embrulhado as unknown as Record<string, unknown>)[nome] = async (...args: unknown[]) => {
      const resultado = await original(...args);
      disparar();
      return resultado;
    };
  }
  return embrulhado;
}
