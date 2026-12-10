import { describe, expect, it } from 'vitest';
import { adiarLocal, concluirLocal, editarLocal, progresso, removerLocal, separar, vazio } from '../src/estado.ts';
import type { Hoje, Tarefa } from '../src/tipos.ts';

const t = (n: number, prazo: string | null = '2026-12-08'): Tarefa => ({ id: `id-${n}`, titulo: `Tarefa ${n}`, esforco: 'M', prazo });
const HOJE: Hoje = {
  dia: '2026-12-08',
  abertas: [t(1, '2026-12-05'), t(2), t(3)],
  feitas: [t(4)],
  semPrazo: [t(5, null), t(6, null)],
  proximas: [t(7, '2026-12-10'), t(8, '2026-12-20')],
  recorrentes: [],
};
const ids = (lista: readonly Tarefa[]) => lista.map((x) => x.id);

describe('estado da tela Hoje', () => {
  it('progresso: feitas sobre feitas + abertas (atrasadas contam)', () => {
    expect(progresso(HOJE)).toEqual({ feitas: 1, planejadas: 4, fracao: 0.25 });
    expect(progresso({ ...HOJE, abertas: [], feitas: [] })).toEqual({ feitas: 0, planejadas: 0, fracao: 0 });
  });

  it('separa atrasadas das de hoje', () => {
    const { atrasadas, deHoje } = separar(HOJE);
    expect(ids(atrasadas)).toEqual(['id-1']);
    expect(ids(deHoje)).toEqual(['id-2', 'id-3']);
  });

  it('vazio só quando não há nada em lista nenhuma', () => {
    expect(vazio(HOJE)).toBe(false);
    const nada: Hoje = { dia: HOJE.dia, abertas: [], feitas: [], semPrazo: [], proximas: [], recorrentes: [] };
    expect(vazio(nada)).toBe(true);
    expect(vazio({ ...nada, semPrazo: [t(1, null)] })).toBe(false);
    expect(vazio({ ...nada, recorrentes: [{ ...t(1), recorrencia: { tipo: 'diaria' } }] })).toBe(false);
  });

  it('concluir move para as feitas, de qualquer lista; id desconhecido não muda nada', () => {
    const depois = concluirLocal(HOJE, 'id-2');
    expect(ids(depois.abertas)).toEqual(['id-1', 'id-3']);
    expect(ids(depois.feitas)).toEqual(['id-4', 'id-2']);
    expect(progresso(depois).fracao).toBe(0.5);
    expect(ids(concluirLocal(HOJE, 'id-5').semPrazo)).toEqual(['id-6']);
    expect(concluirLocal(HOJE, 'x')).toBe(HOJE);
  });

  it('adiar leva para as próximas, na ordem da data', () => {
    const depois = adiarLocal(HOJE, 'id-1', '2026-12-15');
    expect(ids(depois.abertas)).toEqual(['id-2', 'id-3']);
    expect(ids(depois.proximas)).toEqual(['id-7', 'id-1', 'id-8']);
    expect(progresso(depois)).toMatchObject({ feitas: 1, planejadas: 3 });
  });

  it('editar: título muda no lugar; o prazo decide a lista', () => {
    expect(editarLocal(HOJE, { ...t(2), titulo: 'Novo' }).abertas[1]?.titulo).toBe('Novo');
    expect(ids(editarLocal(HOJE, t(2, '2026-12-20')).proximas)).toEqual(['id-7', 'id-8', 'id-2']);
    const semPrazo = editarLocal(HOJE, t(3, null));
    expect(ids(semPrazo.abertas)).toEqual(['id-1', 'id-2']);
    expect(ids(semPrazo.semPrazo)).toEqual(['id-5', 'id-6', 'id-3']);
    // Da lista sem prazo para hoje: entra entre as abertas, pela data.
    expect(ids(editarLocal(HOJE, t(6, '2026-12-01')).abertas)).toEqual(['id-6', 'id-1', 'id-2', 'id-3']);
  });

  it('remover tira de qualquer lista sem contar como feita', () => {
    const depois = removerLocal(HOJE, 'id-7');
    expect(ids(depois.proximas)).toEqual(['id-8']);
    expect(depois.feitas).toEqual(HOJE.feitas);
    expect(removerLocal(HOJE, 'x')).toBe(HOJE);
  });

  it('recorrente: editar muda o título nas duas listas; remover tira das duas', () => {
    const academia: Tarefa = { id: 'r', titulo: 'Academia', esforco: 'M', prazo: '2026-12-01', recorrencia: { tipo: 'diaria' } };
    const comRecorrente: Hoje = { ...HOJE, abertas: [...HOJE.abertas, { ...academia, prazo: HOJE.dia }], recorrentes: [academia] };
    const editada = editarLocal(comRecorrente, { ...academia, prazo: HOJE.dia, titulo: 'Musculação' });
    expect(editada.abertas.find((x) => x.id === 'r')).toMatchObject({ titulo: 'Musculação', prazo: HOJE.dia });
    expect(editada.recorrentes[0]).toMatchObject({ titulo: 'Musculação', prazo: '2026-12-01' });
    const removida = removerLocal(comRecorrente, 'r');
    expect(ids(removida.abertas)).not.toContain('r');
    expect(removida.recorrentes).toEqual([]);
    // Concluir a ocorrência de hoje não tira a recorrente da lista.
    expect(concluirLocal(comRecorrente, 'r').recorrentes).toEqual([academia]);
  });
});
