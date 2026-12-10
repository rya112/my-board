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

/** Nada na tela: nem para hoje, nem feita, nem para depois, nem sem prazo, nem recorrente. */
export function vazio(hoje: Hoje): boolean {
  return hoje.abertas.length + hoje.feitas.length + hoje.semPrazo.length + hoje.proximas.length + hoje.recorrentes.length === 0;
}

/*
 * Atualizações otimistas: a tela muda no toque e o banco confirma depois.
 * Se a gravação falhar, a tela recarrega o estado verdadeiro.
 */

const semEla = (lista: readonly Tarefa[], id: string) => lista.filter((t) => t.id !== id);
/** Ordem estável por prazo: quem já estava antes continua antes. */
const porPrazo = (lista: Tarefa[]) => lista.sort((a, b) => (a.prazo ?? '').localeCompare(b.prazo ?? ''));

function tirar(hoje: Hoje, id: string): Hoje {
  return { ...hoje, abertas: semEla(hoje.abertas, id), semPrazo: semEla(hoje.semPrazo, id), proximas: semEla(hoje.proximas, id) };
}

function encontrar(hoje: Hoje, id: string): Tarefa | undefined {
  return [...hoje.abertas, ...hoje.semPrazo, ...hoje.proximas].find((t) => t.id === id);
}

/** Põe a tarefa (aberta) na lista certa para o prazo dela. Se já estava na mesma lista, fica no lugar. */
export function recolocar(hoje: Hoje, tarefa: Tarefa): Hoje {
  const noLugar = (lista: readonly Tarefa[]) => lista.some((t) => t.id === tarefa.id);
  const trocar = (lista: readonly Tarefa[]) => lista.map((t) => (t.id === tarefa.id ? tarefa : t));
  const base = tirar(hoje, tarefa.id);
  if (tarefa.prazo === null) {
    return { ...base, semPrazo: noLugar(hoje.semPrazo) ? trocar(hoje.semPrazo) : [...base.semPrazo, tarefa] };
  }
  if (tarefa.prazo <= hoje.dia) {
    return { ...base, abertas: porPrazo(noLugar(hoje.abertas) ? trocar(hoje.abertas) : [...base.abertas, tarefa]) };
  }
  return { ...base, proximas: porPrazo(noLugar(hoje.proximas) ? trocar(hoje.proximas) : [...base.proximas, tarefa]) };
}

export function concluirLocal(hoje: Hoje, id: string): Hoje {
  const tarefa = encontrar(hoje, id);
  if (!tarefa) return hoje;
  const base = tirar(hoje, id);
  return { ...base, feitas: [...base.feitas, tarefa] };
}

export function adiarLocal(hoje: Hoje, id: string, prazo: string): Hoje {
  const tarefa = encontrar(hoje, id);
  return tarefa ? recolocar(hoje, { ...tarefa, prazo }) : hoje;
}

export function editarLocal(hoje: Hoje, tarefa: Tarefa): Hoje {
  if (tarefa.recorrencia) {
    // Recorrente: só o título muda, na ocorrência de hoje e na lista das recorrentes.
    const titulo = (lista: readonly Tarefa[]) => lista.map((t) => (t.id === tarefa.id ? { ...t, titulo: tarefa.titulo } : t));
    return { ...hoje, abertas: titulo(hoje.abertas), recorrentes: titulo(hoje.recorrentes) };
  }
  return encontrar(hoje, tarefa.id) ? recolocar(hoje, tarefa) : hoje;
}

/** Remover uma recorrente para de repetir: some também da lista das recorrentes. */
export function removerLocal(hoje: Hoje, id: string): Hoje {
  const recorrente = hoje.recorrentes.some((t) => t.id === id);
  if (!encontrar(hoje, id) && !recorrente) return hoje;
  return { ...tirar(hoje, id), recorrentes: semEla(hoje.recorrentes, id) };
}
