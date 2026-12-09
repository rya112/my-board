import { type RepositorioTarefas, somarDias } from '@my-board/core';
import type { Hoje, Tarefa } from './tipos.ts';

/**
 * O que a tela Hoje usa. No aparelho, vem do SQLite (`dadosDoRepositorio`); no navegador,
 * durante o desenvolvimento, de uma lista em memória com exemplos.
 *
 * Mexer numa tarefa que já não está aberta (ou reabrir uma que está) é erro: a tela recarrega.
 */
export interface Dados {
  hoje(): Promise<Hoje>;
  criar(nova: { titulo: string; prazo: string | null }): Promise<void>;
  concluir(id: string): Promise<void>;
  /** Sem `prazo`, adia para amanhã. */
  adiar(id: string, prazo?: string): Promise<void>;
  editar(id: string, mudancas: { titulo?: string; prazo?: string | null }): Promise<void>;
  remover(id: string): Promise<void>;
  /** Desfaz uma conclusão ou remoção. */
  reabrir(id: string): Promise<void>;
}

type Estado = 'aberta' | 'concluida' | 'removida';

interface Registro {
  tarefa: Tarefa;
  estado: Estado;
  feitaEm: string | null;
}

const porPrazo = (a: Tarefa, b: Tarefa) => (a.prazo ?? '').localeCompare(b.prazo ?? '');

/** Tarefas em memória: somem ao fechar o app. `dia` diz que dia é hoje. */
export function dadosEmMemoria(dia: () => string, iniciais: readonly Tarefa[] = []): Dados {
  const registros = new Map<string, Registro>(iniciais.map((t) => [t.id, { tarefa: t, estado: 'aberta', feitaEm: null }]));
  let contador = 0;

  function aberta(id: string): Registro {
    const r = registros.get(id);
    if (r?.estado !== 'aberta') throw new Error(`tarefa não está aberta: ${id}`);
    return r;
  }

  return {
    async hoje() {
      const hoje = dia();
      const abertas = [...registros.values()].filter((r) => r.estado === 'aberta').map((r) => r.tarefa);
      return {
        dia: hoje,
        abertas: abertas.filter((t) => t.prazo !== null && t.prazo <= hoje).sort(porPrazo),
        feitas: [...registros.values()].filter((r) => r.estado === 'concluida' && r.feitaEm === hoje).map((r) => r.tarefa),
        semPrazo: abertas.filter((t) => t.prazo === null),
        proximas: abertas.filter((t) => t.prazo !== null && t.prazo > hoje).sort(porPrazo),
      };
    },
    async criar({ titulo, prazo }) {
      const id = `memoria-${++contador}`;
      registros.set(id, { tarefa: { id, titulo: titulo.trim(), esforco: 'M', prazo }, estado: 'aberta', feitaEm: null });
    },
    async concluir(id) {
      const r = aberta(id);
      r.estado = 'concluida';
      r.feitaEm = dia();
    },
    async adiar(id, prazo) {
      const r = aberta(id);
      r.tarefa = { ...r.tarefa, prazo: prazo ?? somarDias(dia(), 1) };
    },
    async editar(id, mudancas) {
      const r = aberta(id);
      r.tarefa = { ...r.tarefa, ...mudancas };
    },
    async remover(id) {
      aberta(id).estado = 'removida';
    },
    async reabrir(id) {
      const r = registros.get(id);
      if (!r || r.estado === 'aberta') throw new Error(`tarefa já está aberta: ${id}`);
      r.estado = 'aberta';
      r.feitaEm = null;
    },
  };
}

/** Exemplos para ver a tela funcionando no navegador, sem o banco do aparelho. */
export function tarefasDeExemplo(dia: string): Tarefa[] {
  return [
    { id: 'exemplo-1', titulo: 'Pagar a conta de luz', esforco: 'P', prazo: somarDias(dia, -1) },
    { id: 'exemplo-2', titulo: 'Estudar 1h', esforco: 'M', prazo: dia },
    { id: 'exemplo-3', titulo: 'Revisar a semana', esforco: 'M', prazo: dia },
    { id: 'exemplo-4', titulo: 'Ler um capítulo', esforco: 'P', prazo: null },
    { id: 'exemplo-5', titulo: 'Marcar dentista', esforco: 'P', prazo: somarDias(dia, 3) },
  ];
}

/** A tela Hoje sobre o repositório do banco. */
export function dadosDoRepositorio(repo: RepositorioTarefas, dia: () => string): Dados {
  async function exigir<T>(resultado: Promise<T | null>, id: string): Promise<void> {
    if ((await resultado) === null) throw new Error(`tarefa fora do estado esperado: ${id}`);
  }
  return {
    async hoje() {
      const hoje = dia();
      const [doDia, feitas] = await Promise.all([repo.doDia(hoje), repo.feitasNoDia(hoje)]);
      return { dia: hoje, feitas, ...doDia };
    },
    async criar(nova) {
      await repo.criar({ ...nova, origem: 'manual' });
    },
    concluir: (id) => exigir(repo.concluir(id), id),
    adiar: (id, prazo) => exigir(repo.adiar(id, prazo ?? somarDias(dia(), 1)), id),
    editar: (id, mudancas) => exigir(repo.editar(id, mudancas), id),
    remover: (id) => exigir(repo.remover(id), id),
    reabrir: (id) => exigir(repo.reabrir(id), id),
  };
}
