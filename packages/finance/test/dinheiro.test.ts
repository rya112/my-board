import { describe, expect, it } from 'vitest';
import { casasDaMoeda, formatarDinheiro, paraCentavos } from '../src/dinheiro.ts';

const espacos = (s: string) => s.replace(/\s/g, ' ');

describe('paraCentavos', () => {
  it.each([
    ['-123.45', -12345],
    ['123,45', 12345],
    ['1.234,56', 123456],
    ['1,234.56', 123456],
    ['10.5', 1050],
    ['0,99', 99],
    ['1.234', 123400],
    ['  2345.67 ', 234567],
    ['-0.00', 0],
    ['+59.90', 5990],
  ])('converte %s em %i centavos', (bruto, esperado) => {
    expect(paraCentavos(bruto)).toBe(esperado);
  });

  it.each(['', 'abc', '12a', '-', 'R$ 10'])('recusa %j', (bruto) => {
    expect(() => paraCentavos(bruto)).toThrow();
  });
});

describe('formatarDinheiro', () => {
  it('formata em reais, inclusive negativos', () => {
    expect(espacos(formatarDinheiro(123456))).toBe('R$ 1.234,56');
    expect(espacos(formatarDinheiro(-5990))).toBe('-R$ 59,90');
  });

  it('peso chileno usa 0 casas; real e dólar, 2', () => {
    expect(casasDaMoeda('CLP')).toBe(0);
    expect(casasDaMoeda('BRL')).toBe(2);
    expect(casasDaMoeda('USD')).toBe(2);
    expect(formatarDinheiro(15000, 'CLP')).toContain('15.000');
    expect(formatarDinheiro(15000, 'CLP')).not.toContain(',');
  });
});
