import { describe, expect, it } from 'vitest';
import { dataValida, descreverProposta, horaValida, type Proposta, propostaSimples, validarProposta } from '../src/captura.ts';

const HOJE = '2026-12-08';
const base: Proposta = { tipo: 'tarefa', titulo: 'Pagar IPVA', data: '2026-12-11', hora: null, esforco: 'P', recorrencia: null };

describe('validarProposta', () => {
  it('aceita e normaliza espaços do título', () => {
    expect(validarProposta({ ...base, titulo: '  Pagar   IPVA ' })).toEqual({ ok: true, proposta: base });
  });

  it('recusa data inexistente, hora inválida e título vazio', () => {
    expect(validarProposta({ ...base, data: '2026-02-30' })).toMatchObject({ ok: false, motivo: 'data inválida: 2026-02-30' });
    expect(validarProposta({ ...base, hora: '25:00' })).toMatchObject({ ok: false });
    expect(validarProposta({ ...base, titulo: '   ' })).toMatchObject({ ok: false, motivo: 'título vazio' });
    expect(validarProposta({ ...base, recorrencia: { tipo: 'mensal', dia: 32 } })).toMatchObject({ ok: false });
    expect(validarProposta({ ...base, recorrencia: { tipo: 'semanal', dias: [] } })).toMatchObject({ ok: false });
  });

  it('ideia perde data, hora e recorrência', () => {
    const r = validarProposta({ ...base, tipo: 'ideia', hora: '10:00', recorrencia: { tipo: 'diaria' } });
    expect(r).toMatchObject({ ok: true, proposta: { tipo: 'ideia', data: null, hora: null, recorrencia: null } });
  });
});

describe('datas e horas', () => {
  it('dataValida', () => {
    expect(dataValida('2028-02-29')).toBe(true);
    expect(dataValida('2027-02-29')).toBe(false);
    expect(dataValida('11/12/2026')).toBe(false);
  });

  it('horaValida', () => {
    expect(horaValida('07:05')).toBe(true);
    expect(horaValida('7:05')).toBe(false);
    expect(horaValida('24:00')).toBe(false);
  });
});

describe('descreverProposta', () => {
  it('tarefa com prazo, hoje e sem prazo', () => {
    expect(descreverProposta(base, HOJE)).toBe('Criar a tarefa “Pagar IPVA” para sex 11/12?');
    expect(descreverProposta({ ...base, data: HOJE }, HOJE)).toBe('Criar a tarefa “Pagar IPVA” para hoje?');
    expect(descreverProposta({ ...base, data: null }, HOJE)).toBe('Criar a tarefa “Pagar IPVA” sem prazo?');
  });

  it('evento com hora', () => {
    expect(descreverProposta({ ...base, tipo: 'evento', titulo: 'Dentista', data: '2026-12-09', hora: '14:00' }, HOJE)).toBe(
      'Anotar o evento “Dentista” em qua 09/12, às 14:00?',
    );
  });

  it('recorrências', () => {
    const semanal = {
      ...base,
      titulo: 'Estudar Spring AI',
      data: '2026-12-14',
      recorrencia: { tipo: 'semanal', dias: ['seg', 'qua'] },
    } as const;
    expect(descreverProposta(semanal, HOJE)).toBe('Criar a tarefa “Estudar Spring AI” toda segunda e quarta, a partir de seg 14/12?');
    expect(descreverProposta({ ...base, data: null, recorrencia: { tipo: 'mensal', dia: 5 } }, HOJE)).toBe(
      'Criar a tarefa “Pagar IPVA” todo dia 5?',
    );
  });

  it('ideia', () => {
    expect(descreverProposta({ ...base, tipo: 'ideia', titulo: 'Vídeo sobre RAG em Java' }, HOJE)).toBe(
      'Guardar a ideia “Vídeo sobre RAG em Java”?',
    );
  });
});

describe('propostaSimples', () => {
  it('vira tarefa para hoje com o texto inteiro', () => {
    expect(propostaSimples('  comprar   pão ', HOJE)).toEqual({
      tipo: 'tarefa',
      titulo: 'comprar pão',
      data: HOJE,
      hora: null,
      esforco: 'M',
      recorrencia: null,
    });
  });
});
