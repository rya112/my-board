import { MAX_TITULO, type NovaTarefa, type Proposta } from '@my-board/core';

/**
 * Como uma proposta confirmada vira tarefa. A hora vai no título ("Dentista às 09:00"),
 * porque a lista não mostra notas; quando a agenda chegar (#11), evento vira evento.
 */
export function tarefaDaProposta(p: Proposta): NovaTarefa {
  const titulo = p.hora ? `${p.titulo} às ${p.hora}` : p.titulo;
  // Recorrente sem data começa hoje (quem decide o dia é a confirmação, que já mostrou a data).
  return {
    titulo: titulo.slice(0, MAX_TITULO),
    prazo: p.data,
    esforco: p.esforco,
    origem: 'captura',
    ...(p.recorrencia && p.data ? { recorrencia: p.recorrencia } : {}),
  };
}
