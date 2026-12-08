import { and, asc, count, eq, isNull, lte } from 'drizzle-orm';
import type { Banco } from '../db/cliente.ts';
import { conclusoes, tarefas } from '../db/schema.ts';

export interface TarefaResumo {
  readonly id: string;
  readonly titulo: string;
  readonly esforco: 'P' | 'M' | 'G';
  readonly prazo: string | null;
}

export interface Dia {
  /** Abertas com prazo até o dia (atrasadas primeiro). */
  readonly tarefas: readonly TarefaResumo[];
  /** Abertas sem prazo, só a contagem. */
  readonly semPrazo: number;
}

/** O que o bot (e depois o Mini App) precisa das tarefas. */
export interface RepositorioTarefas {
  doDia(dia: string): Promise<Dia>;
  criar(dados: { titulo: string; prazo: string | null; origem: string }): Promise<TarefaResumo>;
  /** Conclui uma tarefa aberta e registra o evento. `null` se ela não existe ou já não está aberta. */
  concluir(id: string): Promise<TarefaResumo | null>;
  /** Muda o prazo de uma tarefa aberta. `null` se ela não existe ou já não está aberta. */
  adiar(id: string, novoPrazo: string): Promise<TarefaResumo | null>;
  /** Tira uma tarefa aberta das listas (estado `removida`; a linha continua no banco). */
  remover(id: string): Promise<TarefaResumo | null>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const idValido = (id: string) => UUID.test(id);

const resumo = { id: tarefas.id, titulo: tarefas.titulo, esforco: tarefas.esforco, prazo: tarefas.prazo };

export function criarRepositorioTarefas({ db }: Pick<Banco, 'db'>): RepositorioTarefas {
  return {
    async doDia(dia) {
      const [lista, [semPrazo]] = await Promise.all([
        db
          .select(resumo)
          .from(tarefas)
          .where(and(eq(tarefas.estado, 'aberta'), lte(tarefas.prazo, dia)))
          .orderBy(asc(tarefas.prazo), asc(tarefas.criadaEm)),
        db
          .select({ total: count() })
          .from(tarefas)
          .where(and(eq(tarefas.estado, 'aberta'), isNull(tarefas.prazo))),
      ]);
      return { tarefas: lista, semPrazo: semPrazo?.total ?? 0 };
    },

    async criar({ titulo, prazo, origem }) {
      const [criada] = await db.insert(tarefas).values({ titulo, prazo, origem }).returning(resumo);
      if (!criada) throw new Error('O banco não devolveu a tarefa criada.');
      return criada;
    },

    async concluir(id) {
      if (!idValido(id)) return null;
      return db.transaction(async (tx) => {
        const [tarefa] = await tx
          .update(tarefas)
          .set({ estado: 'concluida' })
          .where(and(eq(tarefas.id, id), eq(tarefas.estado, 'aberta')))
          .returning(resumo);
        if (!tarefa) return null;
        await tx.insert(conclusoes).values({ tarefaId: tarefa.id, dataOcorrencia: tarefa.prazo });
        return tarefa;
      });
    },

    async adiar(id, novoPrazo) {
      if (!idValido(id)) return null;
      const [tarefa] = await db
        .update(tarefas)
        .set({ prazo: novoPrazo })
        .where(and(eq(tarefas.id, id), eq(tarefas.estado, 'aberta')))
        .returning(resumo);
      return tarefa ?? null;
    },

    async remover(id) {
      if (!idValido(id)) return null;
      const [tarefa] = await db
        .update(tarefas)
        .set({ estado: 'removida' })
        .where(and(eq(tarefas.id, id), eq(tarefas.estado, 'aberta')))
        .returning(resumo);
      return tarefa ?? null;
    },
  };
}
