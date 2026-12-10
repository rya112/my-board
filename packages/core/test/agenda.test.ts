import { describe, expect, it } from 'vitest';
import {
  AGENDA_PADRAO,
  AVISOS_PADRAO,
  descreverEvento,
  type EventoAgenda,
  eventosDoDia,
  janelaDaAgenda,
  lerConfigAgenda,
  planejarAvisos,
} from '../src/index.ts';

const SP = 'America/Sao_Paulo'; // UTC-3, sem horário de verão
const HOJE = '2026-12-09';
/** Instante em São Paulo. */
const sp = (dia: string, hora: string) => Date.parse(`${dia}T${hora}:00-03:00`);
const evento = (id: string, titulo: string, inicio: number, fim: number, diaInteiro = false): EventoAgenda => ({
  id,
  titulo,
  inicio,
  fim,
  diaInteiro,
  calendario: '1',
});

describe('eventosDoDia', () => {
  it('dia todo primeiro, depois pela hora; outros dias ficam de fora', () => {
    const eventos = [
      evento('a', 'Dentista', sp(HOJE, '14:00'), sp(HOJE, '15:00')),
      evento('b', 'Reunião', sp(HOJE, '09:00'), sp(HOJE, '10:30')),
      evento('c', 'Aniversário da Ana', Date.parse(`${HOJE}T00:00:00Z`), Date.parse('2026-12-10T00:00:00Z'), true),
      evento('d', 'Amanhã', sp('2026-12-10', '09:00'), sp('2026-12-10', '10:00')),
    ];
    expect(eventosDoDia(eventos, HOJE, SP).map(descreverEvento)).toEqual([
      'Dia todo: Aniversário da Ana',
      '09:00–10:30 Reunião',
      '14:00–15:00 Dentista',
    ]);
  });

  it('dia todo usa o dia do calendário, não o fuso; o fim é exclusivo', () => {
    const ferias = evento('f', 'Férias', Date.parse('2026-12-20T00:00:00Z'), Date.parse('2026-12-23T00:00:00Z'), true);
    expect(eventosDoDia([ferias], '2026-12-19', SP)).toEqual([]);
    expect(eventosDoDia([ferias], '2026-12-20', SP)).toHaveLength(1);
    expect(eventosDoDia([ferias], '2026-12-22', SP)).toHaveLength(1);
    expect(eventosDoDia([ferias], '2026-12-23', SP)).toEqual([]);
  });

  it('evento que atravessa a meia-noite aparece nos dois dias; o que termina à meia-noite, só no primeiro', () => {
    const plantao = evento('p', 'Plantão', sp(HOJE, '22:00'), sp('2026-12-10', '06:00'));
    expect(eventosDoDia([plantao], HOJE, SP).map(descreverEvento)).toEqual(['22:00 Plantão']);
    expect(eventosDoDia([plantao], '2026-12-10', SP).map(descreverEvento)).toEqual(['até 06:00 Plantão']);
    const festa = evento('q', 'Festa', sp(HOJE, '20:00'), sp('2026-12-10', '00:00'));
    expect(eventosDoDia([festa], '2026-12-10', SP)).toEqual([]);
  });

  it('título vazio vira "(sem título)"', () => {
    expect(eventosDoDia([evento('x', '  ', sp(HOJE, '08:00'), sp(HOJE, '08:30'))], HOJE, SP)[0]?.titulo).toBe('(sem título)');
  });
});

describe('janela e configuração', () => {
  it('janela com folga de um dia nas pontas', () => {
    expect(janelaDaAgenda(HOJE, 14)).toEqual({ de: Date.parse('2026-12-08T00:00:00Z'), ate: Date.parse('2026-12-24T00:00:00Z') });
  });

  it('começa desligada; lê o gravado e descarta o que não é texto', () => {
    expect(lerConfigAgenda(undefined)).toEqual(AGENDA_PADRAO);
    expect(AGENDA_PADRAO.ligada).toBe(false);
    expect(lerConfigAgenda({ ligada: true, ocultos: ['3', 4, null] })).toEqual({ ligada: true, ocultos: ['3'] });
  });
});

describe('resumo da manhã com a agenda', () => {
  const config = { ...AVISOS_PADRAO, ligados: true };
  it('os eventos do dia entram no resumo, mesmo sem tarefa', () => {
    const [aviso] = planejarAvisos({
      config,
      hoje: HOJE,
      agora: '06:00',
      tarefas: [],
      eventos: [evento('b', 'Reunião', sp(HOJE, '09:00'), sp(HOJE, '10:00'))],
      fuso: SP,
      dias: 1,
    });
    expect(aviso?.corpo).toBe('Nada vence hoje. ✨ 📅 09:00–10:00 Reunião');
    expect(aviso?.linhas[0]).toBe('📅 09:00–10:00 Reunião');
  });

  it('com tarefa: a agenda vem antes nas linhas', () => {
    const [aviso] = planejarAvisos({
      config,
      hoje: HOJE,
      agora: '06:00',
      tarefas: [{ id: 't', titulo: 'Pagar luz', esforco: 'P', prazo: HOJE }],
      eventos: [evento('b', 'Reunião', sp(HOJE, '09:00'), sp(HOJE, '10:00'))],
      fuso: SP,
      dias: 1,
    });
    expect(aviso?.linhas.slice(0, 2)).toEqual(['📅 09:00–10:00 Reunião', '1 para hoje:']);
  });
});
