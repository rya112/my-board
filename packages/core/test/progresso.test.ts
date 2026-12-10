import { describe, expect, it } from 'vitest';
import {
  estagioDaArvore,
  inicioDoMapa,
  intensidade,
  lerRecompensas,
  mapaDasSemanas,
  mapaDosDias,
  motivoParaNaoResgatar,
  nivelDoXp,
  type Recompensa,
  validarRecompensas,
} from '../src/index.ts';

describe('nivelDoXp', () => {
  it('começa no nível 1 e pede 100 × n para subir', () => {
    expect(nivelDoXp(0)).toEqual({ nivel: 1, noNivel: 0, doNivel: 100 });
    expect(nivelDoXp(99)).toEqual({ nivel: 1, noNivel: 99, doNivel: 100 });
    expect(nivelDoXp(100)).toEqual({ nivel: 2, noNivel: 0, doNivel: 200 });
    expect(nivelDoXp(300)).toEqual({ nivel: 3, noNivel: 0, doNivel: 300 });
    expect(nivelDoXp(650)).toEqual({ nivel: 4, noNivel: 50, doNivel: 400 });
  });

  it('XP negativo (só estornos) fica no nível 1', () => {
    expect(nivelDoXp(-30)).toEqual({ nivel: 1, noNivel: 0, doNivel: 100 });
  });
});

describe('mapaDosDias', () => {
  it('faixas fixas de intensidade', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 40].map(intensidade)).toEqual([0, 1, 2, 2, 3, 3, 4, 4]);
  });

  it('12 colunas de segunda a domingo, a última é a semana de hoje', () => {
    // 2026-12-10 é uma quinta.
    const mapa = mapaDosDias(['2026-12-10', '2026-12-10', '2026-12-07', '2026-09-14', '2026-09-13'], '2026-12-10');
    expect(mapa).toHaveLength(12);
    expect(mapa.every((s) => s.length === 7)).toBe(true);
    expect(mapa[0]?.[0]?.dia).toBe('2026-09-21');
    expect(inicioDoMapa('2026-12-10')).toBe('2026-09-21');
    const ultima = mapa[11] ?? [];
    expect(ultima.map((c) => c.dia)).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]);
    expect(ultima[0]).toMatchObject({ quantidade: 1, intensidade: 1, futuro: false });
    expect(ultima[3]).toMatchObject({ quantidade: 2, intensidade: 2, futuro: false });
    expect(ultima[4]).toMatchObject({ quantidade: 0, futuro: true });
    // Fora do período não entra.
    expect(mapa.flat().reduce((n, c) => n + c.quantidade, 0)).toBe(3);
  });
});

describe('mapaDasSemanas', () => {
  it('as últimas semanas até a atual; sem registro fica vazia', () => {
    const mapa = mapaDasSemanas(
      [
        { inicio: '2026-11-23', estado: 'cumprida', metas: [] },
        { inicio: '2026-11-30', estado: 'congelada', metas: [] },
      ],
      { inicio: '2026-12-07', estado: 'em-andamento' },
      4,
    );
    expect(mapa).toEqual([
      { inicio: '2026-11-16', estado: 'sem-registro' },
      { inicio: '2026-11-23', estado: 'cumprida' },
      { inicio: '2026-11-30', estado: 'congelada' },
      { inicio: '2026-12-07', estado: 'em-andamento' },
    ]);
  });
});

describe('estagioDaArvore', () => {
  it('cresce com o total de semanas cumpridas', () => {
    expect(estagioDaArvore(0)).toEqual({ estagio: 0, nome: 'semente', faltam: 1 });
    expect(estagioDaArvore(1)).toEqual({ estagio: 1, nome: 'broto', faltam: 2 });
    expect(estagioDaArvore(5)).toEqual({ estagio: 2, nome: 'muda', faltam: 1 });
    expect(estagioDaArvore(12)).toEqual({ estagio: 4, nome: 'árvore', faltam: 12 });
    expect(estagioDaArvore(100)).toEqual({ estagio: 5, nome: 'árvore com frutos', faltam: null });
  });
});

describe('recompensas', () => {
  const livro: Recompensa = { id: 'r1', nome: 'Um livro', custo: 1000 };

  it('valida nome, custo e repetidas', () => {
    expect(validarRecompensas([livro])).toBeNull();
    expect(validarRecompensas([{ ...livro, nome: '  ' }])).toBe('Cada recompensa precisa de um nome.');
    expect(validarRecompensas([{ ...livro, custo: 0 }])).toMatch(/vai de 1 a 1\.000\.000 XP/);
    expect(validarRecompensas([{ ...livro, custo: 1.5 }])).toMatch(/custo/);
    expect(validarRecompensas([{ ...livro, nome: 'x'.repeat(61) }])).toMatch(/até 60/);
    expect(validarRecompensas([livro, livro])).toBe('Recompensas repetidas.');
    expect(validarRecompensas(Array.from({ length: 31 }, (_, i) => ({ ...livro, id: `r${i}` })))).toMatch(/No máximo 30/);
  });

  it('lê do banco descartando o que não vale', () => {
    expect(lerRecompensas(undefined)).toEqual([]);
    expect(lerRecompensas('x')).toEqual([]);
    expect(lerRecompensas([livro, { id: 'r2', nome: 'Cinema', custo: -1 }, null, { id: 'r1', nome: 'Dup', custo: 5 }])).toEqual([livro]);
  });

  it('nunca deixa o saldo negativo', () => {
    expect(motivoParaNaoResgatar(1000, 1000)).toBeNull();
    expect(motivoParaNaoResgatar(940, 1000)).toBe('Faltam 60 XP.');
  });
});
