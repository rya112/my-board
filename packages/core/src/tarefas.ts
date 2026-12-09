import type { Esforco } from './index.ts';

/** O que as telas precisam de uma tarefa. */
export interface TarefaResumo {
  readonly id: string;
  readonly titulo: string;
  readonly esforco: Esforco;
  /** 'AAAA-MM-DD', ou `null` para tarefa sem prazo. */
  readonly prazo: string | null;
}

export interface TarefasDoDia {
  /** Abertas com prazo até o dia, atrasadas primeiro. */
  readonly abertas: readonly TarefaResumo[];
  /** Abertas sem prazo, das mais antigas para as mais novas. */
  readonly semPrazo: readonly TarefaResumo[];
  /** Abertas com prazo depois do dia, pela data. */
  readonly proximas: readonly TarefaResumo[];
}

export interface NovaTarefa {
  readonly titulo: string;
  readonly prazo?: string | null;
  readonly esforco?: Esforco;
  readonly notas?: string | null;
  /** De onde veio: manual, captura, rotina, finance, trip… */
  readonly origem?: string;
}

/**
 * Onde as tarefas ficam guardadas. A implementação usa o SQLite do aparelho; os métodos
 * que mudam uma tarefa devolvem `null` se ela não existe ou já não está aberta.
 */
export interface RepositorioTarefas {
  doDia(dia: string): Promise<TarefasDoDia>;
  /** Concluídas no dia (no fuso do aparelho), na ordem em que foram concluídas. */
  feitasNoDia(dia: string): Promise<TarefaResumo[]>;
  criar(nova: NovaTarefa): Promise<TarefaResumo>;
  /** Conclui e registra o evento no livro de conclusões. */
  concluir(id: string): Promise<TarefaResumo | null>;
  adiar(id: string, novoPrazo: string): Promise<TarefaResumo | null>;
  editar(id: string, mudancas: { titulo?: string; prazo?: string | null }): Promise<TarefaResumo | null>;
  /** Tira a tarefa das listas (estado `removida`; a linha continua no banco). */
  remover(id: string): Promise<TarefaResumo | null>;
  /**
   * Desfaz uma conclusão (registrando `desfeita` no livro) ou uma remoção: a tarefa volta
   * a ficar aberta. `null` se ela não existe ou já está aberta.
   */
  reabrir(id: string): Promise<TarefaResumo | null>;
}
