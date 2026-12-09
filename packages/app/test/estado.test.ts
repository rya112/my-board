import { describe, expect, it } from 'vitest';
import { adiarLocal, concluirLocal, editarLocal, progresso, separar } from '../src/estado.ts';
import type { Hoje, Tarefa } from '../src/tipos.ts';

const t = (n: number, prazo: string | null = '2026-12-08'): Tarefa => ({ id: `id-${n}`, titulo: `Tarefa ${n}`, esforco: 'M', prazo });
const HOJE: Hoje = { dia: '2026-12-08', abertas: [t(1, '2026-12-05'), t(2), t(3)], feitas: [t(4)], semPrazo: 2 };

describe('estado da tela Hoje', () => {
  it('progresso: feitas sobre feitas + abertas (atrasadas contam)', () => {
    expect(progresso(HOJE)).toEqual({ feitas: 1, planejadas: 4, fracao: 0.25 });
    expect(progresso({ ...HOJE, abertas: [], feitas: [] })).toEqual({ feitas: 0, planejadas: 0, fracao: 0 });
  });

  it('separa atrasadas das de hoje', () => {
    const { atrasadas, deHoje } = separar(HOJE);
    expect(atrasadas.map((x) => x.id)).toEqual(['id-1']);
    expect(deHoje.map((x) => x.id)).toEqual(['id-2', 'id-3']);
  });

  it('concluir move para as feitas; id desconhecido não muda nada', () => {
    const depois = concluirLocal(HOJE, 'id-2');
    expect(depois.abertas.map((x) => x.id)).toEqual(['id-1', 'id-3']);
    expect(depois.feitas.map((x) => x.id)).toEqual(['id-4', 'id-2']);
    expect(progresso(depois).fracao).toBe(0.5);
    expect(concluirLocal(HOJE, 'x')).toBe(HOJE);
  });

  it('adiar tira da lista sem contar como feita', () => {
    const depois = adiarLocal(HOJE, 'id-1');
    expect(depois.abertas).toHaveLength(2);
    expect(progresso(depois)).toMatchObject({ feitas: 1, planejadas: 3 });
  });

  it('editar: título muda no lugar; prazo futuro sai da lista; sem prazo soma no contador', () => {
    expect(editarLocal(HOJE, { ...t(2), titulo: 'Novo' }).abertas[1]?.titulo).toBe('Novo');
    expect(editarLocal(HOJE, t(2, '2026-12-20')).abertas.map((x) => x.id)).toEqual(['id-1', 'id-3']);
    const semPrazo = editarLocal(HOJE, t(3, null));
    expect(semPrazo.abertas).toHaveLength(2);
    expect(semPrazo.semPrazo).toBe(3);
  });
});
