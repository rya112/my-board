import type { TarefaResumo } from '@my-board/core';

export type Tarefa = TarefaResumo;

export interface Hoje {
  /** 'AAAA-MM-DD' no fuso do aparelho. */
  readonly dia: string;
  /** Abertas com prazo até hoje, atrasadas primeiro, e as ocorrências de hoje das recorrentes. */
  readonly abertas: readonly Tarefa[];
  /** Concluídas hoje. */
  readonly feitas: readonly Tarefa[];
  /** Abertas sem prazo. */
  readonly semPrazo: readonly Tarefa[];
  /** Abertas com prazo depois de hoje, pela data. */
  readonly proximas: readonly Tarefa[];
  /** Recorrentes ativas (#13), com `prazo` = primeira ocorrência. */
  readonly recorrentes: readonly Tarefa[];
}
