import type { RepositorioTarefas, TarefaResumo } from '../../src/tarefas/repositorio.ts';

/** Repositório de tarefas em memória, com as mesmas regras do real (só tarefas abertas mudam). */
export function repositorioEmMemoria() {
  type Linha = { -readonly [K in keyof TarefaResumo]: TarefaResumo[K] } & {
    estado: 'aberta' | 'concluida' | 'removida';
    /** Dia (no fuso) em que foi concluída. */
    feitaEm?: string;
  };
  const tarefas = new Map<string, Linha>();
  let n = 0;
  /** O dia que `concluir` registra; os testes ajustam quando precisam. */
  let diaDeHoje = '2026-12-08';
  const aberta = (id: string) => {
    const t = tarefas.get(id);
    return t?.estado === 'aberta' ? t : null;
  };
  const resumo = ({ id, titulo, esforco, prazo }: Linha): TarefaResumo => ({ id, titulo, esforco, prazo });

  const repo: RepositorioTarefas = {
    async doDia(dia) {
      const abertas = [...tarefas.values()].filter((t) => t.estado === 'aberta');
      return {
        tarefas: abertas
          .filter((t) => t.prazo !== null && t.prazo <= dia)
          .sort((a, b) => (a.prazo ?? '').localeCompare(b.prazo ?? ''))
          .map(resumo),
        semPrazo: abertas.filter((t) => t.prazo === null).length,
      };
    },
    async criar({ titulo, prazo }) {
      const t: Linha = { id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, titulo, esforco: 'M', prazo, estado: 'aberta' };
      tarefas.set(t.id, t);
      return resumo(t);
    },
    async concluir(id) {
      const t = aberta(id);
      if (!t) return null;
      t.estado = 'concluida';
      t.feitaEm = diaDeHoje;
      return resumo(t);
    },
    async adiar(id, novoPrazo) {
      const t = aberta(id);
      if (!t) return null;
      t.prazo = novoPrazo;
      return resumo(t);
    },
    async remover(id) {
      const t = aberta(id);
      if (!t) return null;
      t.estado = 'removida';
      return resumo(t);
    },
    async feitasNoDia(dia) {
      return [...tarefas.values()].filter((t) => t.estado === 'concluida' && t.feitaEm === dia).map(resumo);
    },
    async editar(id, { titulo, prazo }) {
      const t = aberta(id);
      if (!t) return null;
      if (titulo !== undefined) t.titulo = titulo.trim();
      if (prazo !== undefined) t.prazo = prazo;
      return resumo(t);
    },
  };
  return { repo, tarefas, mudarDia: (dia: string) => (diaDeHoje = dia) };
}
