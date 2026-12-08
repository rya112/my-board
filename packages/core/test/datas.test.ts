import { describe, expect, it } from 'vitest';
import { diaCurto, diaNoFuso, horaNoFuso, minutosDoDia, somarDias } from '../src/datas.ts';

describe('diaNoFuso', () => {
  it('usa o dia de São Paulo, não o de UTC', () => {
    // 02:30 UTC de 9/12 ainda é 23:30 de 8/12 em São Paulo.
    expect(diaNoFuso(new Date('2026-12-09T02:30:00Z'))).toBe('2026-12-08');
    expect(diaNoFuso(new Date('2026-12-09T03:00:00Z'))).toBe('2026-12-09');
  });

  it('aceita outro fuso', () => {
    expect(diaNoFuso(new Date('2026-12-09T02:30:00Z'), 'UTC')).toBe('2026-12-09');
  });
});

describe('somarDias', () => {
  it('atravessa mês e ano', () => {
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(somarDias('2027-03-01', -1)).toBe('2027-02-28');
    expect(somarDias('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('recusa data inválida', () => {
    expect(() => somarDias('amanhã', 1)).toThrow(/inválida/);
  });
});

describe('diaCurto', () => {
  it('formata com o dia da semana', () => {
    expect(diaCurto('2026-12-08')).toBe('ter 08/12');
    expect(diaCurto('2027-01-01')).toBe('sex 01/01');
  });
});

describe('horaNoFuso e minutosDoDia', () => {
  it('converte para a hora local', () => {
    // 10:00 UTC = 07:00 em São Paulo (UTC-3, sem horário de verão).
    expect(horaNoFuso(new Date('2026-12-08T10:00:00Z'))).toBe('07:00');
    expect(horaNoFuso(new Date('2026-12-09T03:05:00Z'))).toBe('00:05');
    expect(horaNoFuso(new Date('2026-12-08T10:00:00Z'), 'Europe/Lisbon')).toBe('10:00');
  });

  it('minutos desde a meia-noite', () => {
    expect(minutosDoDia('00:00')).toBe(0);
    expect(minutosDoDia('07:30')).toBe(450);
    expect(minutosDoDia('23:59')).toBe(1439);
  });
});
