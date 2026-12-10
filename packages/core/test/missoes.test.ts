import { describe, expect, it } from 'vitest';
import { descreverMissoes, lerMissoes, MISSOES_PADRAO, validarMissoes, XP_PADRAO, xpDaMissao } from '../src/index.ts';

describe('missões', () => {
  const peca = { id: 'peca', nome: 'Peça da semana publicada', xp: 50 };

  it('vêm com as três do plano de transição', () => {
    expect(lerMissoes(undefined).map((m) => m.nome)).toEqual(['Peça da semana publicada', 'Métricas de domingo registradas', 'Pós 5/5']);
    expect(validarMissoes(MISSOES_PADRAO)).toBeNull();
  });

  it('lista vazia gravada continua vazia', () => {
    expect(lerMissoes([])).toEqual([]);
  });

  it('valida nome, XP e repetidas', () => {
    expect(validarMissoes([{ ...peca, nome: ' ' }])).toBe('Cada missão precisa de um nome.');
    expect(validarMissoes([{ ...peca, xp: -1 }])).toMatch(/vai de 0 a 1000/);
    expect(validarMissoes([{ ...peca, xp: 2.5 }])).toMatch(/XP/);
    expect(validarMissoes([{ ...peca, nome: 'x'.repeat(61) }])).toMatch(/até 60/);
    expect(validarMissoes([peca, peca])).toBe('Missões repetidas.');
    expect(validarMissoes(Array.from({ length: 11 }, (_, i) => ({ ...peca, id: `m${i}` })))).toMatch(/No máximo 10/);
    expect(validarMissoes([{ ...peca, xp: 0 }])).toBeNull();
  });

  it('lê descartando o que não vale', () => {
    expect(lerMissoes([peca, { id: 'x', nome: 'Ruim', xp: 5000 }, 'lixo', { ...peca, nome: 'Dup' }])).toEqual([peca]);
  });

  it('com o XP desligado, marcar rende 0', () => {
    expect(xpDaMissao(XP_PADRAO, peca)).toBe(50);
    expect(xpDaMissao({ ...XP_PADRAO, ligado: false }, peca)).toBe(0);
  });

  it('descreve o andamento da semana', () => {
    expect(descreverMissoes(0, 0)).toBe('Nenhuma missão definida.');
    expect(descreverMissoes(1, 3)).toBe('1 de 3 missões da semana.');
    expect(descreverMissoes(0, 1)).toBe('0 de 1 missão da semana.');
    expect(descreverMissoes(3, 3)).toBe('Todas as 3 missões da semana feitas! 🎯');
  });
});
