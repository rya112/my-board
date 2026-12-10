import type { Recorrencia } from './captura.ts';
import type { Esforco } from './index.ts';
import type { XpDaConclusao } from './xp.ts';

/** O que as telas precisam de uma tarefa. */
export interface TarefaResumo {
  readonly id: string;
  readonly titulo: string;
  readonly esforco: Esforco;
  /**
   * 'AAAA-MM-DD', ou `null` para tarefa sem prazo. Numa recorrente, o dia da ocorrência
   * (nas listas do dia) ou o da primeira ocorrência (em `recorrentes`).
   */
  readonly prazo: string | null;
  /** Só nas recorrentes (#13). */
  readonly recorrencia?: Recorrencia | null;
}

export interface TarefasDoDia {
  /**
   * Abertas com prazo até o dia, atrasadas primeiro, e as ocorrências do dia das recorrentes
   * que ainda não foram concluídas (ocorrência não acumula: a de ontem não aparece).
   */
  readonly abertas: readonly TarefaResumo[];
  /** Abertas sem prazo, das mais antigas para as mais novas. */
  readonly semPrazo: readonly TarefaResumo[];
  /** Abertas com prazo depois do dia, pela data (sem as recorrentes). */
  readonly proximas: readonly TarefaResumo[];
  /** As recorrentes ativas, com `prazo` = primeira ocorrência, das mais antigas às mais novas. */
  readonly recorrentes: readonly TarefaResumo[];
}

export interface NovaTarefa {
  readonly titulo: string;
  readonly prazo?: string | null;
  readonly esforco?: Esforco;
  readonly notas?: string | null;
  /** De onde veio: manual, captura, rotina, finance, trip… */
  readonly origem?: string;
  /** Recorrente: `prazo` é a primeira ocorrência e é obrigatório. */
  readonly recorrencia?: Recorrencia | null;
}

/**
 * Onde as tarefas ficam guardadas. A implementação usa o SQLite do aparelho; os métodos
 * que mudam uma tarefa devolvem `null` se ela não existe ou já não está aberta.
 */
/** Uma conclusão e o XP que ela rendeu (#14); `xp` é `null` com o XP desligado. */
export type Concluida = TarefaResumo & { readonly xp: XpDaConclusao | null };

export interface RepositorioTarefas {
  doDia(dia: string): Promise<TarefasDoDia>;
  /** Concluídas no dia (no fuso do aparelho), na ordem em que foram concluídas. */
  feitasNoDia(dia: string): Promise<TarefaResumo[]>;
  criar(nova: NovaTarefa): Promise<TarefaResumo>;
  /**
   * Conclui e registra o evento no livro de conclusões. Numa recorrente, conclui só a
   * ocorrência de hoje (ela continua aberta para as próximas); `null` se hoje não tem
   * ocorrência ou ela já foi concluída.
   */
  concluir(id: string): Promise<Concluida | null>;
  /** Recorrentes não se adiam (`null`): amanhã, se for dia, a ocorrência aparece de novo. */
  adiar(id: string, novoPrazo: string): Promise<TarefaResumo | null>;
  /** Numa recorrente, o prazo é o dia da primeira ocorrência. */
  editar(id: string, mudancas: { titulo?: string; prazo?: string | null }): Promise<TarefaResumo | null>;
  /** Tira a tarefa das listas (estado `removida`; a linha continua no banco). Numa recorrente, para de repetir. */
  remover(id: string): Promise<TarefaResumo | null>;
  /**
   * Desfaz uma conclusão (registrando `desfeita` no livro) ou uma remoção: a tarefa volta
   * a ficar aberta. Numa recorrente aberta, desfaz a conclusão da ocorrência de hoje.
   * `null` se não há o que desfazer.
   */
  reabrir(id: string): Promise<TarefaResumo | null>;
}
