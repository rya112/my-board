import { describe, expect, it } from 'vitest';
import {
  AVISOS_PADRAO,
  type ConfigAvisos,
  emFerias,
  ID_AVISOS_MAX,
  ID_AVISOS_MIN,
  lerConfigAvisos,
  planejarAvisos,
  type TarefaResumo,
  validarConfigAvisos,
} from '../src/index.ts';

const ligados: ConfigAvisos = { ...AVISOS_PADRAO, ligados: true };
const t = (id: string, prazo: string | null, titulo = id): TarefaResumo => ({ id, titulo, esforco: 'M', prazo });
const HOJE = '2026-12-09'; // quarta

describe('lerConfigAvisos', () => {
  it('sem nada gravado, vale o padrão (desligados, 07:00 e 21:30, sem férias)', () => {
    expect(lerConfigAvisos(undefined)).toEqual(AVISOS_PADRAO);
    expect(AVISOS_PADRAO).toEqual({ ligados: false, manha: '07:00', noite: '21:30', ferias: null });
  });

  it('guarda o que é válido e troca só o que não é', () => {
    expect(lerConfigAvisos({ ligados: true, manha: '06:30', noite: null, ferias: { de: '2026-12-20', ate: '2027-01-05' } })).toEqual({
      ligados: true,
      manha: '06:30',
      noite: null,
      ferias: { de: '2026-12-20', ate: '2027-01-05' },
    });
    expect(lerConfigAvisos({ ligados: 'sim', manha: '25:00', noite: 7, ferias: { de: '2026-12-20', ate: '2026-12-01' } })).toEqual(
      AVISOS_PADRAO,
    );
  });
});

describe('validarConfigAvisos', () => {
  it('aceita o padrão e recusa horário, data ou período inválidos', () => {
    expect(validarConfigAvisos(ligados)).toBeNull();
    expect(validarConfigAvisos({ ...ligados, manha: '7h' })).toMatch(/manhã/);
    expect(validarConfigAvisos({ ...ligados, noite: '24:00' })).toMatch(/noite/);
    expect(validarConfigAvisos({ ...ligados, ferias: { de: '2026-02-30', ate: '2026-03-01' } })).toMatch(/inválidas/);
    expect(validarConfigAvisos({ ...ligados, ferias: { de: '2026-12-10', ate: '2026-12-09' } })).toMatch(/antes/);
  });
});

describe('emFerias', () => {
  it('inclui as duas pontas', () => {
    const f = { de: '2026-12-20', ate: '2026-12-22' };
    expect(['2026-12-19', '2026-12-20', '2026-12-22', '2026-12-23'].map((d) => emFerias(d, f))).toEqual([false, true, true, false]);
    expect(emFerias(HOJE, null)).toBe(false);
  });
});

describe('planejarAvisos', () => {
  it('desligados: nenhum aviso', () => {
    expect(planejarAvisos({ config: AVISOS_PADRAO, hoje: HOJE, agora: '06:00', tarefas: [t('a', HOJE)] })).toEqual([]);
  });

  it('duas semanas de resumos; o check-in só quando há algo em aberto; ids na faixa dos avisos', () => {
    const plano = planejarAvisos({ config: ligados, hoje: HOJE, agora: '06:00', tarefas: [t('a', '2026-12-10')] });
    const manhas = plano.filter((a) => a.tipo === 'manha');
    const noites = plano.filter((a) => a.tipo === 'noite');
    expect(manhas).toHaveLength(14);
    // Hoje nada vence; de amanhã em diante, "a" está em aberto (e atrasada depois de amanhã).
    expect(noites.map((a) => a.dia)).toEqual(manhas.slice(1).map((a) => a.dia));
    expect(new Set(plano.map((a) => a.id)).size).toBe(plano.length);
    for (const a of plano) {
      expect(a.id).toBeGreaterThanOrEqual(ID_AVISOS_MIN);
      expect(a.id).toBeLessThanOrEqual(ID_AVISOS_MAX);
    }
  });

  it('pula o que já passou hoje e os dias de férias', () => {
    const config = { ...ligados, ferias: { de: '2026-12-10', ate: '2026-12-21' } };
    const plano = planejarAvisos({ config, hoje: HOJE, agora: '07:00', tarefas: [t('a', HOJE)], dias: 14 });
    expect(plano.map((a) => `${a.dia} ${a.tipo}`)).toEqual(['2026-12-09 noite', '2026-12-22 manha', '2026-12-22 noite']);
  });

  it('respeita um aviso desligado', () => {
    const plano = planejarAvisos({ config: { ...ligados, manha: null }, hoje: HOJE, agora: '06:00', tarefas: [t('a', HOJE)], dias: 2 });
    expect(plano.map((a) => a.tipo)).toEqual(['noite', 'noite']);
  });

  it('resumo da manhã: contagem, atrasadas primeiro e as sem prazo', () => {
    const tarefas = [t('b', HOJE, 'Estudar'), t('a', '2026-12-07', 'Pagar luz'), t('c', null, 'Ler'), t('d', '2026-12-12', 'Dentista')];
    const [manha] = planejarAvisos({ config: ligados, hoje: HOJE, agora: '06:00', tarefas, dias: 1 });
    expect(manha).toMatchObject({
      tipo: 'manha',
      hora: '07:00',
      titulo: '☀️ Bom dia · qua 09/12',
      corpo: '2 para hoje, 1 atrasada: Pagar luz, Estudar',
      linhas: ['2 para hoje, 1 atrasada:', '• Pagar luz (atrasada)', '• Estudar', 'Sem prazo: 1'],
      acoes: null,
      tarefaId: null,
    });
  });

  it('resumo sem nada vencendo, e com uma só tarefa (com botões)', () => {
    const [vazio] = planejarAvisos({ config: ligados, hoje: HOJE, agora: '06:00', tarefas: [], dias: 1 });
    expect(vazio).toMatchObject({ corpo: 'Nada vence hoje. ✨', acoes: null });
    const [uma] = planejarAvisos({ config: ligados, hoje: HOJE, agora: '06:00', tarefas: [t('x', HOJE, 'Pagar IPVA')], dias: 1 });
    expect(uma).toMatchObject({ corpo: '1 para hoje: Pagar IPVA', acoes: 'tarefa', tarefaId: 'x' });
  });

  it('check-in: uma tarefa com botões; várias com "adiar todas"', () => {
    const [, uma] = planejarAvisos({ config: ligados, hoje: HOJE, agora: '06:00', tarefas: [t('x', HOJE, 'Pagar IPVA')], dias: 1 });
    expect(uma).toMatchObject({ tipo: 'noite', corpo: 'Ficou em aberto: Pagar IPVA. Feito ou amanhã?', acoes: 'tarefa', tarefaId: 'x' });
    const [, varias] = planejarAvisos({
      config: ligados,
      hoje: HOJE,
      agora: '06:00',
      tarefas: [t('x', HOJE, 'A'), t('y', HOJE, 'B')],
      dias: 1,
    });
    expect(varias).toMatchObject({ corpo: '2 em aberto: A, B', acoes: 'adiar-todas', tarefaId: null });
  });

  it('lista longa: corta e mostra quantas faltam', () => {
    const tarefas = Array.from({ length: 9 }, (_, i) => t(`t${i}`, HOJE, `T${i}`));
    const [manha] = planejarAvisos({ config: ligados, hoje: HOJE, agora: '06:00', tarefas, dias: 1 });
    expect(manha?.linhas.at(-1)).toBe('+3 no app');
    expect(manha?.linhas).toHaveLength(8);
  });
});

describe('planejarAvisos com recorrentes (#13)', () => {
  const academia: TarefaResumo = { ...t('r', '2026-12-01', 'Academia'), recorrencia: { tipo: 'semanal', dias: ['seg', 'qua'] } };

  it('a ocorrência de hoje entra no dia; as próximas saem da regra; não acumula como atrasada', () => {
    const plano = planejarAvisos({
      config: ligados,
      hoje: HOJE,
      agora: '06:00',
      tarefas: [{ ...academia, prazo: HOJE }],
      recorrentes: [academia],
      dias: 6,
    });
    const manhas = plano.filter((a) => a.tipo === 'manha');
    // qua (hoje), qui, sex, sáb, dom, seg
    expect(manhas.map((a) => a.corpo)).toEqual([
      '1 para hoje: Academia',
      'Nada vence hoje. ✨',
      'Nada vence hoje. ✨',
      'Nada vence hoje. ✨',
      'Nada vence hoje. ✨',
      '1 para hoje: Academia',
    ]);
  });

  it('concluída hoje (fora das abertas): o resumo de hoje não a mostra, o da próxima ocorrência sim', () => {
    const plano = planejarAvisos({ config: ligados, hoje: HOJE, agora: '06:00', tarefas: [], recorrentes: [academia], dias: 6 });
    const manhas = plano.filter((a) => a.tipo === 'manha').map((a) => a.corpo);
    expect(manhas[0]).toBe('Nada vence hoje. ✨');
    expect(manhas[5]).toBe('1 para hoje: Academia');
  });
});
