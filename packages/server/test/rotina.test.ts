import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AVISOS_PADRAO, emFerias, interpretarRotina, lerRotina } from '../src/avisos/rotina.ts';

describe('interpretarRotina', () => {
  it('arquivo vazio ou sem avisos: padrões', () => {
    expect(interpretarRotina('')).toEqual(AVISOS_PADRAO);
    expect(interpretarRotina('fuso: America/Sao_Paulo\n')).toEqual(AVISOS_PADRAO);
  });

  it('horários próprios, com ou sem aspas, e false desliga', () => {
    expect(interpretarRotina('avisos:\n  resumo_manha: 06:45\n  checkin_noite: false\n')).toEqual({
      resumoManha: '06:45',
      checkinNoite: null,
      ferias: [],
    });
    expect(interpretarRotina('avisos:\n  resumo_manha: "08:00"\n').resumoManha).toBe('08:00');
  });

  it('férias como períodos de/ate', () => {
    const r = interpretarRotina('ferias:\n  - de: 2026-12-24\n    ate: 2027-01-03\n');
    expect(r.ferias).toEqual([{ de: '2026-12-24', ate: '2027-01-03' }]);
  });

  it('aceita as outras seções (blocos, gamificação) sem validá-las aqui', () => {
    expect(() => interpretarRotina('blocos:\n  - nome: Pós\ngamificacao:\n  ativa: true\n')).not.toThrow();
  });

  it('o exemplo versionado é válido', async () => {
    const exemplo = await readFile(new URL('../../../config/rotina.example.yaml', import.meta.url), 'utf8');
    expect(interpretarRotina(exemplo)).toMatchObject({ resumoManha: '07:00', checkinNoite: '21:30' });
  });

  it('erros dizem o campo e o que corrigir', () => {
    expect(() => interpretarRotina('avisos:\n  resumo_manha: 25:00\n')).toThrow(/HH:MM[\s\S]*avisos\.resumo_manha/);
    expect(() => interpretarRotina('avisos:\n  resumo_manha: true\n')).toThrow(/false para desligar[\s\S]*resumo_manha/);
    expect(() => interpretarRotina('avisos:\n  resumo_manhã: "07:00"\n')).toThrow(/resumo_manhã/);
    expect(() => interpretarRotina('ferias:\n  - de: 2027-01-03\n    ate: 2026-12-24\n')).toThrow(/depois/);
    expect(() => interpretarRotina('ferias:\n  - de: 2026-02-30\n    ate: 2026-03-01\n')).toThrow(/AAAA-MM-DD/);
    expect(() => interpretarRotina('avisos: [\n')).toThrow(/YAML válido/);
  });
});

describe('lerRotina', () => {
  let pasta: string;
  beforeAll(async () => {
    pasta = await mkdtemp(join(tmpdir(), 'myboard-rotina-'));
  });
  afterAll(() => rm(pasta, { recursive: true, force: true }));

  it('sem arquivo: padrões, avisando que não veio do arquivo', async () => {
    expect(await lerRotina(join(pasta, 'nao-existe.yaml'))).toEqual({ avisos: AVISOS_PADRAO, doArquivo: false });
  });

  it('com arquivo: o conteúdo dele', async () => {
    const caminho = join(pasta, 'rotina.yaml');
    await writeFile(caminho, 'avisos:\n  resumo_manha: "06:30"\n');
    expect(await lerRotina(caminho)).toMatchObject({ avisos: { resumoManha: '06:30' }, doArquivo: true });
  });
});

describe('emFerias', () => {
  const ferias = [{ de: '2026-12-24', ate: '2027-01-03' }];
  it('inclui o primeiro e o último dia', () => {
    expect(emFerias('2026-12-23', ferias)).toBe(false);
    expect(emFerias('2026-12-24', ferias)).toBe(true);
    expect(emFerias('2027-01-03', ferias)).toBe(true);
    expect(emFerias('2027-01-04', ferias)).toBe(false);
  });
});
