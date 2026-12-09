import type { TarefaResumo } from '@my-board/core';

export type Tarefa = TarefaResumo;

export interface Hoje {
  /** 'AAAA-MM-DD' no fuso do aparelho. */
  readonly dia: string;
  /** Abertas com prazo até hoje, atrasadas primeiro. */
  readonly abertas: readonly Tarefa[];
  /** Concluídas hoje. */
  readonly feitas: readonly Tarefa[];
  /** Abertas sem prazo. */
  readonly semPrazo: readonly Tarefa[];
  /** Abertas com prazo depois de hoje, pela data. */
  readonly proximas: readonly Tarefa[];
}
