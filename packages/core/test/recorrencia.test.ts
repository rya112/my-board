import { describe, expect, it } from 'vitest';
import { descreverRecorrencia, type Recorrencia, recorrenciaValida, validarProposta } from '../src/captura.ts';
import { somarDias } from '../src/datas.ts';
import { propostaSimples } from '../src/interpretar.ts';
import { ocorreEm, proximaOcorrencia } from '../src/recorrencia.ts';

const HOJE = '2026-12-09'; // quarta-feira

/** Os dias com ocorrência em [de, de + n). */
function dias(r: Recorrencia, inicio: string, de: string, n: number): string[] {
  const lista: string[] = [];
  for (let i = 0; i < n; i++) {
    const d = somarDias(de, i);
    if (ocorreEm(r, inicio, d)) lista.push(d);
  }
  return lista;
}

describe('ocorreEm', () => {
  it('nada antes do início', () => {
    expect(ocorreEm({ tipo: 'diaria' }, HOJE, '2026-12-08')).toBe(false);
    expect(ocorreEm({ tipo: 'diaria' }, HOJE, HOJE)).toBe(true);
  });

  it('dias úteis: segunda a sexta', () => {
    expect(dias({ tipo: 'dias_uteis' }, '2026-12-01', '2026-12-07', 7)).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
    ]);
  });

  it('semanal: só os dias escolhidos', () => {
    expect(dias({ tipo: 'semanal', dias: ['seg', 'qua'] }, '2026-12-01', '2026-12-07', 14)).toEqual([
      '2026-12-07',
      '2026-12-09',
      '2026-12-14',
      '2026-12-16',
    ]);
  });

  it('mensal: dia N; o mês sem esse dia usa o último', () => {
    const r: Recorrencia = { tipo: 'mensal', dia: 31 };
    expect(dias(r, '2026-12-01', '2026-12-01', 121)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31']);
    expect(dias({ tipo: 'mensal', dia: 29 }, '2028-01-01', '2028-02-01', 29)).toEqual(['2028-02-29']); // bissexto
  });

  it('1º domingo e última sexta do mês', () => {
    expect(dias({ tipo: 'mensal_semana', ordem: 1, dia: 'dom' }, '2026-12-01', '2026-12-01', 89)).toEqual([
      '2026-12-06',
      '2027-01-03',
      '2027-02-07',
    ]);
    expect(dias({ tipo: 'mensal_semana', ordem: -1, dia: 'sex' }, '2026-12-01', '2026-12-01', 89)).toEqual([
      '2026-12-25',
      '2027-01-29',
      '2027-02-26',
    ]);
    expect(dias({ tipo: 'mensal_semana', ordem: 4, dia: 'qua' }, '2026-12-01', '2026-12-01', 31)).toEqual(['2026-12-23']);
  });
});

describe('proximaOcorrencia', () => {
  it('a partir do dia dado, inclusive, e nunca antes do início', () => {
    expect(proximaOcorrencia({ tipo: 'semanal', dias: ['seg'] }, '2026-12-01', HOJE)).toBe('2026-12-14');
    expect(proximaOcorrencia({ tipo: 'diaria' }, '2026-12-01', HOJE)).toBe(HOJE);
    expect(proximaOcorrencia({ tipo: 'diaria' }, '2027-01-10', HOJE)).toBe('2027-01-10');
    expect(proximaOcorrencia({ tipo: 'mensal', dia: 31 }, '2027-02-01', '2027-02-01')).toBe('2027-02-28');
  });
});

describe('recorrenciaValida e descrição', () => {
  it('valida a forma', () => {
    expect(recorrenciaValida({ tipo: 'mensal_semana', ordem: 1, dia: 'dom' })).toBe(true);
    expect(recorrenciaValida({ tipo: 'mensal_semana', ordem: 5 as 1, dia: 'dom' })).toBe(false);
    expect(recorrenciaValida({ tipo: 'anual' } as unknown as Recorrencia)).toBe(false);
    expect(
      validarProposta({
        tipo: 'tarefa',
        titulo: 'x',
        data: HOJE,
        hora: null,
        esforco: 'M',
        recorrencia: { tipo: 'mensal_semana', ordem: -1, dia: 'sex' },
      }).ok,
    ).toBe(true);
  });

  it('descreve em português, com o artigo certo', () => {
    expect(descreverRecorrencia({ tipo: 'semanal', dias: ['sab', 'dom'] })).toBe('todo sábado e domingo');
    expect(descreverRecorrencia({ tipo: 'semanal', dias: ['seg', 'qua', 'sex'] })).toBe('toda segunda, quarta e sexta');
    expect(descreverRecorrencia({ tipo: 'mensal_semana', ordem: 1, dia: 'dom' })).toBe('todo 1º domingo do mês');
    expect(descreverRecorrencia({ tipo: 'mensal_semana', ordem: 2, dia: 'ter' })).toBe('toda 2ª terça do mês');
    expect(descreverRecorrencia({ tipo: 'mensal_semana', ordem: -1, dia: 'sex' })).toBe('toda última sexta do mês');
  });
});

describe('propostaSimples: recorrência', () => {
  const casos: [string, string, string | null, Recorrencia][] = [
    ['academia toda segunda e quarta às 7', 'Academia', '2026-12-09', { tipo: 'semanal', dias: ['seg', 'qua'] }],
    ['tomar remédio todo dia às 8', 'Tomar remédio', HOJE, { tipo: 'diaria' }],
    ['estudar todos os dias', 'Estudar', HOJE, { tipo: 'diaria' }],
    ['bater ponto nos dias úteis', 'Bater ponto', HOJE, { tipo: 'dias_uteis' }],
    ['relatório de segunda a sexta', 'Relatório', HOJE, { tipo: 'dias_uteis' }],
    ['pagar aluguel todo dia 5', 'Pagar aluguel', '2027-01-05', { tipo: 'mensal', dia: 5 }],
    ['pagar conta todo mês no dia 31', 'Pagar conta', '2026-12-31', { tipo: 'mensal', dia: 31 }],
    ['reunião de pais todo 1º sábado', 'Reunião de pais', '2027-01-02', { tipo: 'mensal_semana', ordem: 1, dia: 'sab' }],
    ['feira toda última sexta do mês', 'Feira', '2026-12-25', { tipo: 'mensal_semana', ordem: -1, dia: 'sex' }],
    ['regar plantas toda segunda, quarta e sexta-feira', 'Regar plantas', HOJE, { tipo: 'semanal', dias: ['seg', 'qua', 'sex'] }],
    ['missa todo domingo', 'Missa', '2026-12-13', { tipo: 'semanal', dias: ['dom'] }],
    ['jogar bola aos sábados', 'Jogar bola', '2026-12-12', { tipo: 'semanal', dias: ['sab'] }],
    ['aula toda terça a partir de 15/12', 'Aula', '2026-12-15', { tipo: 'semanal', dias: ['ter'] }],
  ];
  for (const [texto, titulo, data, recorrencia] of casos) {
    it(texto, () => {
      expect(propostaSimples(texto, HOJE)).toMatchObject({ tipo: 'tarefa', titulo, data, recorrencia });
    });
  }

  it('hora continua entendida junto com a recorrência', () => {
    expect(propostaSimples('pilates às terças e quintas às 18h', HOJE)).toMatchObject({
      titulo: 'Pilates',
      hora: '18:00',
      data: '2026-12-10',
      recorrencia: { tipo: 'semanal', dias: ['ter', 'qui'] },
    });
  });

  it('sem pedido de repetição, nada muda', () => {
    expect(propostaSimples('ligar pra mãe na segunda', HOJE)).toMatchObject({ data: '2026-12-14', recorrencia: null });
    expect(propostaSimples('dentista dia 15 às 9', HOJE)).toMatchObject({ data: '2026-12-15', recorrencia: null });
    expect(propostaSimples('comprar todo o material', HOJE)).toMatchObject({ titulo: 'Comprar todo o material', recorrencia: null });
  });
});
