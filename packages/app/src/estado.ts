import type { Hoje, Tarefa } from './tipos.ts';

/** Feitas hoje sobre o planejado (feitas + abertas até hoje, atrasadas inclusive). */
export function progresso(hoje: Hoje): { feitas: number; planejadas: number; fracao: number } {
  const feitas = hoje.feitas.length;
  const planejadas = feitas + hoje.abertas.length;
  return { feitas, planejadas, fracao: planejadas === 0 ? 0 : feitas / planejadas };
}

export function separar(hoje: Hoje): { atrasadas: Tarefa[]; deHoje: Tarefa[] } {
  return {
    atrasadas: hoje.abertas.filter((t) => t.prazo !== null && t.prazo < hoje.dia),
    deHoje: hoje.abertas.filter((t) => t.prazo === hoje.dia),
  };
}

/*
 * Atualizações otimistas: a tela muda no toque e o armazenamento confirma depois.
 * Se a gravação falhar, a tela recarrega o estado verdadeiro.
 */

export function concluirLocal(hoje: Hoje, id: string): Hoje {
  const tarefa = hoje.abertas.find((t) => t.id === id);
  if (!tarefa) return hoje;
  return { ...hoje, abertas: hoje.abertas.filter((t) => t.id !== id), feitas: [...hoje.feitas, tarefa] };
}

export function adiarLocal(hoje: Hoje, id: string): Hoje {
  return { ...hoje, abertas: hoje.abertas.filter((t) => t.id !== id) };
}

/** Editar pode tirar a tarefa da lista (prazo depois de hoje, ou sem prazo). */
export function editarLocal(hoje: Hoje, tarefa: Tarefa): Hoje {
  const fica = tarefa.prazo !== null && tarefa.prazo <= hoje.dia;
  const semPrazo = hoje.semPrazo + (tarefa.prazo === null ? 1 : 0);
  return {
    ...hoje,
    semPrazo,
    abertas: fica ? hoje.abertas.map((t) => (t.id === tarefa.id ? tarefa : t)) : hoje.abertas.filter((t) => t.id !== tarefa.id),
  };
}
