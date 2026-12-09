import { type RepositorioTarefas, somarDias } from '@my-board/core';
import type { Hoje, Tarefa } from './tipos.ts';

/**
 * O que a tela Hoje usa. No aparelho, vem do SQLite (`dadosDoRepositorio`); no navegador,
 * durante o desenvolvimento, de uma lista em memória com exemplos.
 */
export interface Dados {
  hoje(): Promise<Hoje>;
  concluir(id: string): Promise<void>;
  /** Sem `prazo`, adia para amanhã. */
  adiar(id: string, prazo?: string): Promise<void>;
  editar(id: string, mudancas: { titulo?: string; prazo?: string | null }): Promise<void>;
}

interface Registro {
  tarefa: Tarefa;
  feitaEm: string | null;
}

/** Tarefas em memória: somem ao fechar o app. `dia` diz que dia é hoje. */
export function dadosEmMemoria(dia: () => string, iniciais: readonly Tarefa[] = []): Dados {
  const registros = new Map<string, Registro>(iniciais.map((t) => [t.id, { tarefa: t, feitaEm: null }]));

  function aberta(id: string): Registro {
    const r = registros.get(id);
    if (!r || r.feitaEm !== null) throw new Error(`tarefa não está aberta: ${id}`);
    return r;
  }

  return {
    async hoje() {
      const hoje = dia();
      const todas = [...registros.values()];
      const abertas = todas
        .filter((r) => r.feitaEm === null && r.tarefa.prazo !== null && r.tarefa.prazo <= hoje)
        .map((r) => r.tarefa)
        .sort((a, b) => (a.prazo ?? '').localeCompare(b.prazo ?? ''));
      return {
        dia: hoje,
        abertas,
        feitas: todas.filter((r) => r.feitaEm === hoje).map((r) => r.tarefa),
        semPrazo: todas.filter((r) => r.feitaEm === null && r.tarefa.prazo === null).length,
      };
    },
    async concluir(id) {
      aberta(id).feitaEm = dia();
    },
    async adiar(id, prazo) {
      const r = aberta(id);
      r.tarefa = { ...r.tarefa, prazo: prazo ?? somarDias(dia(), 1) };
    },
    async editar(id, mudancas) {
      const r = aberta(id);
      r.tarefa = { ...r.tarefa, ...mudancas };
    },
  };
}

/** Exemplos para ver a tela funcionando antes do banco local. */
export function tarefasDeExemplo(dia: string): Tarefa[] {
  return [
    { id: 'exemplo-1', titulo: 'Pagar a conta de luz', esforco: 'P', prazo: somarDias(dia, -1) },
    { id: 'exemplo-2', titulo: 'Estudar 1h', esforco: 'M', prazo: dia },
    { id: 'exemplo-3', titulo: 'Revisar a semana', esforco: 'M', prazo: dia },
    { id: 'exemplo-4', titulo: 'Ler um capítulo', esforco: 'P', prazo: null },
  ];
}

/** A tela Hoje sobre o repositório do banco. Ação sobre tarefa que já não está aberta é erro: a tela recarrega. */
export function dadosDoRepositorio(repo: RepositorioTarefas, dia: () => string): Dados {
  async function exigir<T>(resultado: Promise<T | null>, id: string): Promise<void> {
    if ((await resultado) === null) throw new Error(`tarefa não está aberta: ${id}`);
  }
  return {
    async hoje() {
      const hoje = dia();
      const [{ abertas, semPrazo }, feitas] = await Promise.all([repo.doDia(hoje), repo.feitasNoDia(hoje)]);
      return { dia: hoje, abertas, feitas, semPrazo };
    },
    concluir: (id) => exigir(repo.concluir(id), id),
    adiar: (id, prazo) => exigir(repo.adiar(id, prazo ?? somarDias(dia(), 1)), id),
    editar: (id, mudancas) => exigir(repo.editar(id, mudancas), id),
  };
}
