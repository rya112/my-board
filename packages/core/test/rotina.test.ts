import { describe, expect, it } from 'vitest';
import type { EventoAgenda } from '../src/agenda.ts';
import type { Recorrencia } from '../src/captura.ts';
import { descreverRecorrencia } from '../src/captura.ts';
import { instanteNoFuso } from '../src/datas.ts';
import { lerRecorrencia } from '../src/interpretar.ts';
import {
  type BlocoRotina,
  descreverBloco,
  diferencaRotina,
  ehFerias,
  lerConfigRotina,
  lerDuracao,
  lerHora,
  planejarRotina,
  rotinaDoYaml,
  rotinaParaYaml,
  suspensaoDaRotina,
  validarBloco,
} from '../src/rotina.ts';

const FUSO = 'America/Sao_Paulo';
const HOJE = '2026-12-07'; // segunda
const ids = () => {
  let n = 0;
  return () => `b${++n}`;
};

const POS: BlocoRotina = { id: 'pos', titulo: 'Pós', repete: { tipo: 'dias_uteis' }, hora: '20:00', duracao: 60 };
const PRODUCAO: BlocoRotina = { id: 'prod', titulo: 'Produção', repete: { tipo: 'semanal', dias: ['sab'] }, hora: '09:00', duracao: 210 };
const REVISAO: BlocoRotina = {
  id: 'rev',
  titulo: 'Revisão mensal',
  repete: { tipo: 'mensal_semana', ordem: 1, dia: 'dom' },
  hora: '18:00',
  duracao: 60,
};

describe('instanteNoFuso', () => {
  it('converte a hora local do fuso em instante', () => {
    expect(new Date(instanteNoFuso('2026-12-09', '20:00', FUSO)).toISOString()).toBe('2026-12-09T23:00:00.000Z');
    expect(new Date(instanteNoFuso('2026-07-01', '09:30', 'Europe/Lisbon')).toISOString()).toBe('2026-07-01T08:30:00.000Z');
    expect(new Date(instanteNoFuso('2026-01-01', '09:30', 'Europe/Lisbon')).toISOString()).toBe('2026-01-01T09:30:00.000Z');
  });
});

describe('lerRecorrencia', () => {
  const todas: Recorrencia[] = [
    { tipo: 'diaria' },
    { tipo: 'dias_uteis' },
    { tipo: 'semanal', dias: ['seg', 'qua'] },
    { tipo: 'semanal', dias: ['seg', 'ter', 'qua'] },
    { tipo: 'semanal', dias: ['sab'] },
    { tipo: 'mensal', dia: 15 },
    { tipo: 'mensal_semana', ordem: 1, dia: 'dom' },
    { tipo: 'mensal_semana', ordem: 2, dia: 'seg' },
    { tipo: 'mensal_semana', ordem: -1, dia: 'sex' },
  ];
  it.each(todas)('a descrição volta à mesma regra: %o', (r) => {
    expect(lerRecorrencia(descreverRecorrencia(r))).toEqual(r);
  });
  it('aceita outros jeitos de dizer e recusa texto a mais', () => {
    expect(lerRecorrencia('de segunda a sexta')).toEqual({ tipo: 'dias_uteis' });
    expect(lerRecorrencia('aos sábados')).toEqual({ tipo: 'semanal', dias: ['sab'] });
    expect(lerRecorrencia('todo sábado de manhã')).toBeNull();
    expect(lerRecorrencia('amanhã')).toBeNull();
    expect(lerRecorrencia('')).toBeNull();
  });
});

describe('blocos', () => {
  it('valida com mensagens claras', () => {
    expect(validarBloco(POS)).toBeNull();
    expect(validarBloco({ ...POS, titulo: '  ' })).toBe('Dê um nome ao bloco.');
    expect(validarBloco({ ...POS, hora: '24:00' })).toContain('formato 20:00');
    expect(validarBloco({ ...POS, duracao: 2 })).toContain('5 minutos a 12 horas');
    expect(validarBloco({ ...POS, duracao: 13 * 60 })).toContain('5 minutos a 12 horas');
    expect(validarBloco({ ...POS, repete: { tipo: 'semanal', dias: [] } })).toContain('repetição');
  });

  it('lê duração e hora como a pessoa escreve', () => {
    expect(['1h', '1h30', '1 h 30 min', '90min', '90', '45m'].map((t) => lerDuracao(t))).toEqual([60, 90, 90, 90, 90, 45]);
    expect(lerDuracao('uma hora')).toBeNull();
    expect(lerDuracao(1.5)).toBeNull();
    expect(['8:00', '08:00', '20h', '20h30', '7'].map((t) => lerHora(t))).toEqual(['08:00', '08:00', '20:00', '20:30', null]);
    expect(lerHora(9)).toBe('09:00');
    expect(lerHora('25:00')).toBeNull();
  });

  it('descreve', () => {
    expect(descreverBloco(POS)).toBe('nos dias úteis às 20:00, 1h');
    expect(descreverBloco(PRODUCAO)).toBe('todo sábado às 09:00, 3h30');
    expect(descreverBloco({ ...POS, duracao: 15 })).toBe('nos dias úteis às 20:00, 15min');
  });

  it('configuração gravada: o que não vale fica de fora', () => {
    expect(lerConfigRotina(undefined)).toEqual({ ligada: false, blocos: [] });
    expect(lerConfigRotina({ ligada: true, blocos: [POS, { ...POS, id: 'x', hora: 'meio-dia' }, 'lixo', null] })).toEqual({
      ligada: true,
      blocos: [POS],
    });
  });
});

describe('arquivo YAML', () => {
  it('ida e volta', () => {
    const texto = rotinaParaYaml([POS, PRODUCAO, REVISAO]);
    expect(texto).toContain('# Rotina do My Board');
    expect(texto).toContain('hora: "20:00"');
    expect(texto).toContain('repete: todo 1º domingo do mês');
    const lido = rotinaDoYaml(texto, ids());
    expect(lido).toEqual({
      ok: true,
      blocos: [
        { ...POS, id: 'b1' },
        { ...PRODUCAO, id: 'b2' },
        { ...REVISAO, id: 'b3' },
      ],
    });
  });

  it('aceita o que uma pessoa escreveria à mão', () => {
    const texto = `blocos:
  - titulo: Estudo de IA
    repete: de segunda a sexta
    hora: 21:00
    duracao: 60
  - titulo: Métricas
    repete: aos domingos
    hora: 18h
    duracao: 15min
`;
    expect(rotinaDoYaml(texto, ids())).toEqual({
      ok: true,
      blocos: [
        { id: 'b1', titulo: 'Estudo de IA', repete: { tipo: 'dias_uteis' }, hora: '21:00', duracao: 60 },
        { id: 'b2', titulo: 'Métricas', repete: { tipo: 'semanal', dias: ['dom'] }, hora: '18:00', duracao: 15 },
      ],
    });
  });

  it('erros dizem onde', () => {
    const erro = (t: string) => {
      const r = rotinaDoYaml(t, ids());
      return r.ok ? null : r.erro;
    };
    expect(erro('blocos:\n  - titulo: [aberto\n')).toMatch(/YAML válido \(linha \d+\)/);
    expect(erro('titulo: x')).toBe('O arquivo não tem a lista “blocos”.');
    expect(erro('versao: 2\nblocos: []')).toContain('versão mais nova');
    expect(erro('blocos:\n  - titulo: A\n    repete: todo dia\n    hora: "10:00"\n    duracao: 1h\n    cor: azul\n')).toBe(
      'Bloco 1: campo desconhecido “cor”.',
    );
    expect(erro('blocos:\n  - repete: todo dia\n')).toBe('Bloco 1: falta o titulo.');
    expect(erro('blocos:\n  - titulo: A\n    repete: às vezes\n    hora: "10:00"\n    duracao: 1h\n')).toContain('não entendi o repete');
    expect(erro('blocos:\n  - titulo: A\n    repete: todo dia\n    hora: tarde\n    duracao: 1h\n')).toContain('a hora');
    expect(erro('blocos:\n  - titulo: A\n    repete: todo dia\n    hora: "10:00"\n    duracao: 20h\n')).toContain('12 horas');
    expect(erro('blocos:\n  - titulo: A\n    titulo: B\n')).toMatch(/YAML válido/);
  });

  it('lista vazia é uma rotina vazia', () => {
    expect(rotinaDoYaml('blocos: []\n', ids())).toEqual({ ok: true, blocos: [] });
  });
});

describe('planejarRotina', () => {
  const hora = (ms: number) => new Date(ms).toISOString();

  it('gera as ocorrências da janela, pela hora', () => {
    const plano = planejarRotina({ blocos: [POS, PRODUCAO], hoje: HOJE, fuso: FUSO, dias: 7 });
    // seg a sex: Pós; sáb: Produção.
    expect(plano.map((o) => `${o.titulo} ${hora(o.inicio)}`)).toEqual([
      'Pós 2026-12-07T23:00:00.000Z',
      'Pós 2026-12-08T23:00:00.000Z',
      'Pós 2026-12-09T23:00:00.000Z',
      'Pós 2026-12-10T23:00:00.000Z',
      'Pós 2026-12-11T23:00:00.000Z',
      'Produção 2026-12-12T12:00:00.000Z',
    ]);
    expect(plano.at(-1)?.fim).toBe(Date.parse('2026-12-12T15:30:00Z'));
  });

  it('1º domingo do mês: um por mês', () => {
    const plano = planejarRotina({ blocos: [REVISAO], hoje: HOJE, fuso: FUSO, dias: 70 });
    expect(plano.map((o) => hora(o.inicio).slice(0, 10))).toEqual(['2027-01-03', '2027-02-07'].map((d) => d));
  });

  it('dias suspensos ficam sem rotina', () => {
    const plano = planejarRotina({
      blocos: [POS],
      hoje: HOJE,
      fuso: FUSO,
      dias: 5,
      suspenso: (d) => d === '2026-12-08' || d === '2026-12-09',
    });
    expect(plano).toHaveLength(3);
  });
});

describe('suspensão (férias)', () => {
  const evento = (titulo: string, de: string, ate: string): EventoAgenda => ({
    id: titulo,
    titulo,
    inicio: Date.parse(`${de}T00:00:00Z`),
    fim: Date.parse(`${ate}T00:00:00Z`),
    diaInteiro: true,
    calendario: 'c',
  });

  it('título "Férias", sem olhar acento, maiúsculas e emoji', () => {
    expect(['Férias', 'ferias', ' FÉRIAS! ', '🏖️ Férias'].every(ehFerias)).toBe(true);
    expect(['Férias da Ana', 'Fim das férias', 'Feriado'].some(ehFerias)).toBe(false);
  });

  it('junta as férias dos avisos e os eventos "Férias" da agenda', () => {
    const suspenso = suspensaoDaRotina(
      { de: '2026-12-20', ate: '2026-12-22' },
      [evento('Férias', '2026-12-28', '2027-01-02'), evento('Natal', '2026-12-25', '2026-12-26')],
      FUSO,
    );
    expect(['2026-12-19', '2026-12-20', '2026-12-22', '2026-12-25', '2026-12-28', '2027-01-01', '2027-01-02'].map(suspenso)).toEqual([
      false,
      true,
      true,
      false,
      true,
      true,
      false,
    ]);
  });
});

describe('diferencaRotina', () => {
  const o = (titulo: string, h: number) => ({ titulo, inicio: h * 3_600_000, fim: (h + 1) * 3_600_000 });

  it('o que já está certo fica; o resto sai ou entra', () => {
    const existentes = [
      { id: '1', ...o('Pós', 20) },
      { id: '2', ...o('Estudo', 21) },
      { id: '3', ...o('Pós', 44) },
    ];
    const plano = [o('Pós', 20), o('Pós', 44), o('Estudo', 22)];
    expect(diferencaRotina(existentes, plano)).toEqual({ apagar: ['2'], inserir: [o('Estudo', 22)] });
  });

  it('nada a fazer duas vezes seguidas, e repetidos saem', () => {
    const plano = [o('Pós', 20), o('Pós', 44)];
    expect(diferencaRotina([], plano)).toEqual({ apagar: [], inserir: plano });
    const gravados = plano.map((x, i) => ({ id: String(i), ...x }));
    expect(diferencaRotina(gravados, plano)).toEqual({ apagar: [], inserir: [] });
    expect(diferencaRotina([...gravados, { id: 'dup', ...o('Pós', 20) }], plano)).toEqual({ apagar: ['dup'], inserir: [] });
  });

  it('rotina vazia apaga tudo', () => {
    expect(diferencaRotina([{ id: '1', ...o('Pós', 20) }], [])).toEqual({ apagar: ['1'], inserir: [] });
  });
});
