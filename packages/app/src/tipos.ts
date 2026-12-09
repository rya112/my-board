import type { Esforco } from '@my-board/core';

export interface Tarefa {
  readonly id: string;
  readonly titulo: string;
  readonly esforco: Esforco;
  /** 'AAAA-MM-DD', ou `null` para tarefa sem prazo. */
  readonly prazo: string | null;
}

export interface Hoje {
  /** 'AAAA-MM-DD' no fuso do aparelho. */
  readonly dia: string;
  /** Abertas com prazo até hoje, atrasadas primeiro. */
  readonly abertas: readonly Tarefa[];
  /** Concluídas hoje. */
  readonly feitas: readonly Tarefa[];
  readonly semPrazo: number;
}
