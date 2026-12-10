/**
 * Semana cumprida (#15) no banco: as conclusões de um período (para contar as metas) e as
 * semanas fechadas (`semanas`, só inserção).
 */
import type { ConclusaoDoDia, ResultadoMeta, SemanaFechada } from '@my-board/core';
import type { Banco } from './banco.ts';

/**
 * As conclusões que valem (não desfeitas) entre `de` e `ate`, com o título atual da tarefa.
 * Simples: a tarefa está concluída, no dia da última conclusão. Recorrentes: cada ocorrência
 * cujo último evento é uma conclusão, mesmo que a tarefa tenha sido removida depois.
 */
export async function conclusoesEntre(banco: Banco, de: string, ate: string): Promise<ConclusaoDoDia[]> {
  // Sem funções de janela: o SQLite do Android 8 não tem.
  const depois = (mesma: string) => `not exists (
      select 1 from conclusoes d
       where d.tarefa_id = c.tarefa_id ${mesma}
         and (d.registrada_em > c.registrada_em or (d.registrada_em = c.registrada_em and d.rowid > c.rowid)))`;
  const simples = await banco.consultar<ConclusaoDoDia>(
    `select c.dia, t.titulo from tarefas t join conclusoes c on c.tarefa_id = t.id
      where t.recorrencia is null and t.estado = 'concluida' and c.tipo = 'concluida'
        and c.dia between ? and ? and ${depois('')}`,
    [de, ate],
  );
  const recorrentes = await banco.consultar<ConclusaoDoDia>(
    `select c.data_ocorrencia as dia, t.titulo from tarefas t join conclusoes c on c.tarefa_id = t.id
      where t.recorrencia is not null and c.tipo = 'concluida'
        and c.data_ocorrencia between ? and ? and ${depois('and d.data_ocorrencia = c.data_ocorrencia')}`,
    [de, ate],
  );
  return [...simples, ...recorrentes];
}

export async function semanasFechadas(banco: Banco): Promise<SemanaFechada[]> {
  const linhas = await banco.consultar<{ inicio: string; estado: SemanaFechada['estado']; metas: string }>(
    'select inicio, estado, metas from semanas order by inicio',
  );
  return linhas.map((l) => ({ inicio: l.inicio, estado: l.estado, metas: JSON.parse(l.metas) as ResultadoMeta[] }));
}

/** Grava as semanas que terminaram; uma já fechada fica como estava. */
export async function fecharSemanas(banco: Banco, semanas: readonly SemanaFechada[], agora: Date): Promise<void> {
  if (semanas.length === 0) return;
  await banco.transacao(async (tx) => {
    for (const s of semanas) {
      await tx.executar('insert or ignore into semanas (inicio, estado, metas, fechada_em) values (?, ?, ?, ?)', [
        s.inicio,
        s.estado,
        JSON.stringify(s.metas),
        agora.toISOString(),
      ]);
    }
  });
}

/** O que a semana (`Dados`) usa do banco. */
export interface RepositorioSemanas {
  conclusoesEntre(de: string, ate: string): Promise<ConclusaoDoDia[]>;
  fechadas(): Promise<SemanaFechada[]>;
  fechar(semanas: readonly SemanaFechada[]): Promise<void>;
}

export function repositorioSemanas(banco: Banco, agora: () => Date = () => new Date()): RepositorioSemanas {
  return {
    conclusoesEntre: (de, ate) => conclusoesEntre(banco, de, ate),
    fechadas: () => semanasFechadas(banco),
    fechar: (semanas) => fecharSemanas(banco, semanas, agora()),
  };
}
