import { describe, expect, it } from 'vitest';
import { propostaSimples } from '../src/interpretar.ts';
import { calcularXp, descreverXp, etiquetasDoTitulo, lerConfigXp, normalizarEtiqueta, validarConfigXp, XP_PADRAO } from '../src/xp.ts';

const CRIADA = '2026-12-10T12:00:00.000Z';
const DEPOIS = '2026-12-10T13:00:00.000Z';
const base = { config: XP_PADRAO, esforco: 'M' as const, titulo: 'Estudar', criadaEm: CRIADA, concluidaEm: DEPOIS, jaNoDia: 0 };

describe('etiquetas', () => {
  it('acha #frentes no título, sem olhar maiúsculas e acentos', () => {
    expect(etiquetasDoTitulo('Editar roteiro #Conteúdo e #pós-graduação #conteudo')).toEqual(['conteudo', 'pos-graduacao']);
    expect(etiquetasDoTitulo('Pagar conta nº#3 e C#')).toEqual([]);
    expect(etiquetasDoTitulo('sem etiqueta')).toEqual([]);
  });

  it('normaliza a etiqueta da configuração', () => {
    expect(normalizarEtiqueta('#Conteúdo')).toBe('conteudo');
    expect(normalizarEtiqueta('duas palavras')).toBeNull();
    expect(normalizarEtiqueta('#')).toBeNull();
  });

  it('a captura guarda a etiqueta no título', () => {
    expect(propostaSimples('editar roteiro #conteudo sexta', '2026-12-10').titulo).toBe('Editar roteiro #conteudo');
  });
});

describe('calcularXp', () => {
  it('XP por esforço (5/10/20)', () => {
    expect(['P', 'M', 'G'].map((e) => calcularXp({ ...base, esforco: e as 'P' })?.pontos)).toEqual([5, 10, 20]);
  });

  it('desligado: nada (nem lançamento)', () => {
    expect(calcularXp({ ...base, config: { ...XP_PADRAO, ligado: false } })).toBeNull();
  });

  it('bônus para a frente em foco', () => {
    const config = { ...XP_PADRAO, foco: { etiqueta: 'conteudo', bonus: 50 } };
    expect(calcularXp({ ...base, config, titulo: 'Gravar #Conteúdo' })).toEqual({ pontos: 15, bonus: 5, regra: null });
    expect(calcularXp({ ...base, config, titulo: 'Gravar #outra' })).toEqual({ pontos: 10, bonus: 0, regra: null });
    expect(
      calcularXp({ ...base, config: { ...config, foco: { etiqueta: 'conteudo', bonus: 25 } }, esforco: 'P', titulo: '#conteudo' })?.pontos,
    ).toBe(6);
  });

  it('teto diário corta e depois zera', () => {
    expect(calcularXp({ ...base, jaNoDia: 195 })).toEqual({ pontos: 5, bonus: 0, regra: 'teto' });
    expect(calcularXp({ ...base, jaNoDia: 200 })).toEqual({ pontos: 0, bonus: 0, regra: 'teto' });
    expect(calcularXp({ ...base, jaNoDia: 250 })).toEqual({ pontos: 0, bonus: 0, regra: 'teto' });
    expect(calcularXp({ ...base, config: { ...XP_PADRAO, tetoDiario: null }, jaNoDia: 10_000 })?.pontos).toBe(10);
  });

  it('anti-farm: criada e concluída em menos de 5 min não rende', () => {
    expect(calcularXp({ ...base, concluidaEm: '2026-12-10T12:04:59.000Z' })).toEqual({ pontos: 0, bonus: 0, regra: 'anti-farm' });
    expect(calcularXp({ ...base, concluidaEm: '2026-12-10T12:05:00.000Z' })?.pontos).toBe(10);
    expect(calcularXp({ ...base, config: { ...XP_PADRAO, antiFarmMinutos: null }, concluidaEm: CRIADA })?.pontos).toBe(10);
  });

  it('descreve para a barra "Concluída"', () => {
    expect(descreverXp({ pontos: 10, bonus: 0, regra: null })).toBe('+10 XP');
    expect(descreverXp({ pontos: 15, bonus: 5, regra: null })).toBe('+15 XP (frente em foco)');
    expect(descreverXp({ pontos: 5, bonus: 0, regra: 'teto' })).toBe('+5 XP (teto do dia)');
    expect(descreverXp({ pontos: 0, bonus: 0, regra: 'teto' })).toBe('sem XP: teto do dia alcançado');
    expect(descreverXp({ pontos: 0, bonus: 0, regra: 'anti-farm' })).toBe('sem XP: concluída logo depois de criada');
  });
});

describe('configuração', () => {
  it('valida com mensagens claras', () => {
    expect(validarConfigXp(XP_PADRAO)).toBeNull();
    expect(validarConfigXp({ ...XP_PADRAO, pontos: { P: -1, M: 10, G: 20 } })).toContain('de 0 a 1000');
    expect(validarConfigXp({ ...XP_PADRAO, foco: { etiqueta: 'Conteúdo', bonus: 50 } })).toContain('etiqueta');
    expect(validarConfigXp({ ...XP_PADRAO, foco: { etiqueta: 'conteudo', bonus: 0 } })).toContain('1% a 300%');
    expect(validarConfigXp({ ...XP_PADRAO, tetoDiario: 0 })).toContain('teto');
    expect(validarConfigXp({ ...XP_PADRAO, antiFarmMinutos: 0 })).toContain('1 minuto');
  });

  it('lê o gravado; o que não vale volta ao padrão, campo a campo', () => {
    expect(lerConfigXp(undefined)).toEqual(XP_PADRAO);
    expect(
      lerConfigXp({
        ligado: false,
        pontos: { P: 1, M: 'x' },
        foco: { etiqueta: 'casa', bonus: 20 },
        tetoDiario: null,
        antiFarmMinutos: -3,
      }),
    ).toEqual({
      ligado: false,
      pontos: { P: 1, M: 10, G: 20 },
      foco: { etiqueta: 'casa', bonus: 20 },
      tetoDiario: null,
      antiFarmMinutos: 5,
    });
    expect(lerConfigXp({ foco: { etiqueta: 'Não Vale', bonus: 20 } }).foco).toBeNull();
  });
});
