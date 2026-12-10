import { describe, expect, it } from 'vitest';
import { ID_AVISO_SEMANA } from '../src/avisos.ts';
import {
  type AvaliacaoSemana,
  alternarPausa,
  aoSalvarSemana,
  avaliarSemana,
  avisoDaSemana,
  type ConfigSemana,
  descreverMeta,
  diaDaSemana,
  inicioDaSemana,
  lerConfigSemana,
  pausada,
  planejarAvisoDaSemana,
  SEMANA_PADRAO,
  type SemanaFechada,
  semanasParaFechar,
  sequencia,
  validarConfigSemana,
} from '../src/semana.ts';

// Segunda 07/12/2026 a domingo 13/12/2026.
const SEG = '2026-12-07';
const dia = (n: number) => `2026-12-${String(7 + n).padStart(2, '0')}`;
const config: ConfigSemana = { ...SEMANA_PADRAO, ligada: true, desde: '2026-11-01' };
const semFerias = () => false;
const estudo = (...dias: number[]) => dias.map((n) => ({ dia: dia(n), titulo: 'Estudar 1h #Estudo' }));

describe('dias da semana', () => {
  it('a semana vai de segunda a domingo', () => {
    expect(diaDaSemana(SEG)).toBe(0);
    expect(diaDaSemana(dia(6))).toBe(6);
    expect(inicioDaSemana(dia(6))).toBe(SEG);
    expect(inicioDaSemana(dia(7))).toBe(dia(7));
    expect(inicioDaSemana('2027-01-01')).toBe('2026-12-28');
  });
});

describe('avaliarSemana', () => {
  const avaliar = (conclusoes: { dia: string; titulo: string }[], extra: Partial<Parameters<typeof avaliarSemana>[0]> = {}) =>
    avaliarSemana({ config, inicio: SEG, hoje: '2026-12-20', conclusoes, ferias: semFerias, ...extra });

  it('4 de 5 dias úteis com #estudo + 1 #peca: cumprida', () => {
    const a = avaliar([...estudo(0, 1, 2, 4), { dia: dia(5), titulo: 'Publicar a peça #peca' }]);
    expect(a.estado).toBe('cumprida');
    expect(a.metas.map(descreverMeta)).toEqual(['#estudo: 4 de 4 dias úteis', '#peca: 1 de 1 dia']);
  });

  it('conta dias diferentes; dia útil não conta o fim de semana', () => {
    const a = avaliar([...estudo(0, 0, 1, 5, 6), { dia: dia(5), titulo: 'Publicar #peca' }]);
    expect(a.metas[0]?.feitos).toBe(2);
    expect(a.estado).toBe('nao-cumprida');
  });

  it('só conclusões da semana', () => {
    expect(avaliar(estudo(-1, 7)).metas[0]?.feitos).toBe(0);
  });

  it('semana em andamento até o domingo acabar; cumprida antes, se já cumpriu', () => {
    expect(avaliar(estudo(0), { hoje: dia(6) }).estado).toBe('em-andamento');
    expect(avaliar([...estudo(0, 1, 2, 3), { dia: dia(3), titulo: 'x #peca' }], { hoje: dia(3) }).estado).toBe('cumprida');
  });

  it('férias, pausa ou antes de ligar: congelada, se não cumpriu', () => {
    expect(avaliar(estudo(0), { ferias: (d) => d === dia(2) }).estado).toBe('congelada');
    expect(avaliar(estudo(0), { config: { ...config, pausas: [{ de: dia(4), ate: dia(4) }] } }).estado).toBe('congelada');
    expect(avaliar(estudo(0), { config: { ...config, desde: dia(3) } })).toMatchObject({ estado: 'congelada', congelados: 3 });
    expect(avaliar(estudo(0), { config: { ...config, pausas: [{ de: dia(-10), ate: dia(-1) }] } }).estado).toBe('nao-cumprida');
  });

  it('cumprida mesmo com férias: conta', () => {
    const a = avaliar([...estudo(0, 1, 2, 3), { dia: dia(3), titulo: 'x #peca' }], { ferias: (d) => d === dia(4) });
    expect(a).toMatchObject({ estado: 'cumprida', congelados: 1 });
  });
});

describe('sequencia', () => {
  const s = (inicio: string, estado: SemanaFechada['estado']): SemanaFechada => ({ inicio, estado, metas: [] });

  it('conta as cumpridas seguidas; congelada não conta nem quebra', () => {
    const fechadas = [s('2026-11-02', 'cumprida'), s('2026-11-09', 'nao-cumprida'), s('2026-11-16', 'cumprida')];
    expect(sequencia([...fechadas, s('2026-11-23', 'congelada'), s('2026-11-30', 'cumprida')])).toBe(2);
    expect(sequencia(fechadas)).toBe(1);
    expect(sequencia([...fechadas, s('2026-11-23', 'nao-cumprida')])).toBe(0);
  });

  it('a semana atual entra se já foi cumprida', () => {
    const atual = { estado: 'cumprida' } as AvaliacaoSemana;
    expect(sequencia([s('2026-11-30', 'cumprida')], atual)).toBe(2);
    expect(sequencia([s('2026-11-30', 'cumprida')], { ...atual, estado: 'em-andamento' })).toBe(1);
  });
});

describe('semanasParaFechar', () => {
  it('da semana em que ligou até a passada, depois da última fechada', () => {
    const c = { ...config, desde: '2026-11-18' };
    expect(semanasParaFechar(c, null, dia(3))).toEqual(['2026-11-16', '2026-11-23', '2026-11-30']);
    expect(semanasParaFechar(c, '2026-11-23', dia(3))).toEqual(['2026-11-30']);
    expect(semanasParaFechar(c, '2026-11-30', dia(3))).toEqual([]);
    expect(semanasParaFechar({ ...c, ligada: false }, null, dia(3))).toEqual([]);
  });

  it('religar depois de um tempo não fecha as semanas desligadas', () => {
    expect(semanasParaFechar({ ...config, desde: dia(-3) }, '2026-10-05', dia(3))).toEqual(['2026-11-30']);
  });

  it('no máximo 104 semanas de uma vez', () => {
    expect(semanasParaFechar({ ...config, desde: '2020-01-01' }, null, dia(3))).toHaveLength(104);
  });
});

describe('configuração', () => {
  it('valida as metas', () => {
    expect(validarConfigSemana(config)).toBeNull();
    expect(validarConfigSemana({ ...config, metas: [] })).toBe('Ponha pelo menos uma meta na semana.');
    expect(validarConfigSemana({ ...config, metas: [{ etiqueta: 'estudo', vezes: 6, dias: 'uteis' }] })).toBe(
      'A meta #estudo vai de 1 a 5 dias úteis.',
    );
    expect(validarConfigSemana({ ...config, metas: [{ etiqueta: 'Duas palavras', vezes: 1, dias: 'todos' }] })).toMatch(/palavra só/);
    const dupla = { etiqueta: 'a', vezes: 1, dias: 'todos' } as const;
    expect(validarConfigSemana({ ...config, metas: [dupla, dupla] })).toBe('A etiqueta #a aparece em duas metas.');
    expect(validarConfigSemana({ ...config, aviso: '25:00' })).toMatch(/domingo/);
  });

  it('lê o gravado campo a campo', () => {
    expect(lerConfigSemana(undefined)).toEqual(SEMANA_PADRAO);
    expect(lerConfigSemana({ ligada: true, metas: [{ etiqueta: '#Estudo', vezes: 9, dias: 'uteis' }], aviso: 'x' })).toEqual({
      ...SEMANA_PADRAO,
      metas: [],
      ligada: false,
    });
    const lida = lerConfigSemana({ ...config, pausas: [{ de: dia(0), ate: null }, { de: 'x' }] });
    expect(lida.pausas).toEqual([{ de: dia(0), ate: null }]);
    expect(lida.desde).toBe('2026-11-01');
  });

  it('pausar e retomar', () => {
    const p = alternarPausa(config, dia(1));
    expect(pausada(p)).toBe(true);
    const r = alternarPausa(p, dia(3));
    expect(pausada(r)).toBe(false);
    expect(r.pausas).toEqual([{ de: dia(1), ate: dia(3) }]);
  });

  it('ligar marca o começo da contagem', () => {
    expect(aoSalvarSemana(SEMANA_PADRAO, { ...SEMANA_PADRAO, ligada: true }, dia(2)).desde).toBe(dia(2));
    expect(aoSalvarSemana(config, { ...config, aviso: null }, dia(2)).desde).toBe('2026-11-01');
  });
});

describe('aviso de domingo', () => {
  const a = (estado: AvaliacaoSemana['estado'], feitos: number, congelados = 0): AvaliacaoSemana => ({
    inicio: SEG,
    estado,
    congelados,
    metas: [{ etiqueta: 'estudo', vezes: 4, dias: 'uteis', feitos }],
  });

  it('cumprida, faltando e com descanso', () => {
    expect(avisoDaSemana(a('cumprida', 4), 2)).toEqual({
      titulo: '🏁 Semana cumprida',
      corpo: 'Sequência: 3 semanas. #estudo: 4 de 4 dias úteis',
      linhas: ['Sequência: 3 semanas.', '#estudo: 4 de 4 dias úteis'],
    });
    expect(avisoDaSemana(a('em-andamento', 3), 2).corpo).toBe(
      'Falta: #estudo: 3 de 4 dias úteis. Dá até meia-noite. Sua sequência de 2 semanas recomeça se não fechar.',
    );
    expect(avisoDaSemana(a('em-andamento', 3), 0).corpo).toBe('Falta: #estudo: 3 de 4 dias úteis. Dá até meia-noite.');
    expect(avisoDaSemana(a('em-andamento', 1, 2), 2)).toEqual({
      titulo: '🧊 Semana com descanso',
      corpo: 'Semana com dias congelados (férias, pausa ou antes de ligar): não quebra a sequência. Sequência: 2 semanas.',
      linhas: [
        'Semana com dias congelados (férias, pausa ou antes de ligar): não quebra a sequência.',
        'Sequência: 2 semanas.',
        'Falta: #estudo: 1 de 4 dias úteis.',
      ],
    });
  });
});

describe('planejarAvisoDaSemana', () => {
  const atual = avaliarSemana({ config, inicio: SEG, hoje: dia(3), conclusoes: estudo(0, 1), ferias: semFerias });
  const base = { config, atual, sequenciaAntes: 2, hoje: dia(3), agora: '10:00', ferias: null };

  it('no domingo da semana, no horário escolhido', () => {
    expect(planejarAvisoDaSemana(base)).toMatchObject({
      id: ID_AVISO_SEMANA,
      tipo: 'semana',
      dia: dia(6),
      hora: '19:00',
      titulo: '🗓️ Fechando a semana',
      acoes: null,
    });
  });

  it('nada desligada, pausada, sem horário, nas férias ou depois do horário de domingo', () => {
    expect(planejarAvisoDaSemana({ ...base, config: { ...config, ligada: false } })).toBeNull();
    expect(planejarAvisoDaSemana({ ...base, config: { ...config, aviso: null } })).toBeNull();
    expect(planejarAvisoDaSemana({ ...base, config: alternarPausa(config, dia(2)) })).toBeNull();
    expect(planejarAvisoDaSemana({ ...base, ferias: { de: dia(5), ate: dia(8) } })).toBeNull();
    expect(planejarAvisoDaSemana({ ...base, hoje: dia(6), agora: '19:00' })).toBeNull();
    expect(planejarAvisoDaSemana({ ...base, hoje: dia(6), agora: '18:59' })).not.toBeNull();
  });

  it('lembra as missões (#17) que faltam marcar', () => {
    const aviso = planejarAvisoDaSemana({ ...base, missoesPendentes: ['Peça da semana publicada', 'Pós 5/5'] });
    expect(aviso?.linhas.at(-1)).toBe('Missões: falta Peça da semana publicada · Pós 5/5.');
    expect(aviso?.corpo).toMatch(/Missões: falta Peça da semana publicada · Pós 5\/5\.$/);
    expect(planejarAvisoDaSemana({ ...base, missoesPendentes: [] })?.linhas.some((l) => l.startsWith('Missões'))).toBe(false);
  });
});
