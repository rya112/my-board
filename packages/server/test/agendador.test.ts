import { describe, expect, it } from 'vitest';
import { avisosDevidos, criarAgendador, type EnviadorTelegram, type RepositorioAvisos } from '../src/avisos/agendador.ts';
import { AVISOS_PADRAO, type ConfigAvisos } from '../src/avisos/rotina.ts';
import type { Dia, RepositorioTarefas } from '../src/tarefas/repositorio.ts';

const FUSO = 'America/Sao_Paulo';
/** Hora de São Paulo (UTC-3) em 8/12/2026, uma terça-feira. */
const as = (hora: string, dia = '2026-12-08') => new Date(`${dia}T${hora}:00-03:00`);

describe('avisosDevidos', () => {
  it('nada antes do horário; o aviso vale do horário até 2 h depois', () => {
    expect(avisosDevidos(as('06:59'), FUSO, AVISOS_PADRAO)).toEqual([]);
    expect(avisosDevidos(as('07:00'), FUSO, AVISOS_PADRAO)).toEqual([{ tipo: 'manha', dia: '2026-12-08' }]);
    expect(avisosDevidos(as('08:59'), FUSO, AVISOS_PADRAO)).toEqual([{ tipo: 'manha', dia: '2026-12-08' }]);
    expect(avisosDevidos(as('09:00'), FUSO, AVISOS_PADRAO)).toEqual([]);
    expect(avisosDevidos(as('21:30'), FUSO, AVISOS_PADRAO)).toEqual([{ tipo: 'noite', dia: '2026-12-08' }]);
  });

  it('a janela da noite termina à meia-noite, sem invadir o dia seguinte', () => {
    const tarde: ConfigAvisos = { ...AVISOS_PADRAO, checkinNoite: '23:30' };
    expect(avisosDevidos(as('23:59'), FUSO, tarde)).toEqual([{ tipo: 'noite', dia: '2026-12-08' }]);
    expect(avisosDevidos(as('00:10', '2026-12-09'), FUSO, tarde)).toEqual([]);
  });

  it('aviso desligado não sai', () => {
    expect(avisosDevidos(as('07:00'), FUSO, { ...AVISOS_PADRAO, resumoManha: null })).toEqual([]);
  });

  it('nada nas férias', () => {
    const config: ConfigAvisos = { ...AVISOS_PADRAO, ferias: [{ de: '2026-12-08', ate: '2026-12-10' }] };
    expect(avisosDevidos(as('07:00'), FUSO, config)).toEqual([]);
    expect(avisosDevidos(as('21:30'), FUSO, config)).toEqual([]);
  });

  it('usa o dia e a hora do fuso, não os de UTC', () => {
    // 21:30 em São Paulo já é 00:30 de 9/12 em UTC.
    expect(avisosDevidos(new Date('2026-12-09T00:30:00Z'), FUSO, AVISOS_PADRAO)).toEqual([{ tipo: 'noite', dia: '2026-12-08' }]);
  });
});

describe('agendador', () => {
  const DIA: Dia = {
    tarefas: [{ id: '00000000-0000-4000-8000-000000000001', titulo: 'Pagar IPVA', esforco: 'P', prazo: '2026-12-08' }],
    semPrazo: 0,
  };

  function montar(opcoes: { agora: Date; falharEm?: Set<number>; miniAppUrl?: string; chats?: number[] }) {
    const enviados: { chat: number; texto: string; markup: unknown }[] = [];
    const reservas = new Set<string>();
    const logs: string[] = [];
    const api: EnviadorTelegram = {
      async sendMessage(chat, texto, outros) {
        if (opcoes.falharEm?.has(chat)) throw new Error('falha de rede');
        enviados.push({ chat, texto, markup: outros.reply_markup });
      },
    };
    const avisos: RepositorioAvisos = {
      async reservar(tipo, dia, chat) {
        const chave = `${tipo}|${dia}|${chat}`;
        if (reservas.has(chave)) return false;
        reservas.add(chave);
        return true;
      },
      async liberar(tipo, dia, chat) {
        reservas.delete(`${tipo}|${dia}|${chat}`);
      },
    };
    const tarefas = { doDia: async () => DIA } as unknown as RepositorioTarefas;
    const agendador = criarAgendador({
      api,
      chats: opcoes.chats ?? [111],
      tarefas,
      avisos,
      config: AVISOS_PADRAO,
      fuso: FUSO,
      ...(opcoes.miniAppUrl ? { miniAppUrl: opcoes.miniAppUrl } : {}),
      agora: () => opcoes.agora,
      log: (m) => logs.push(m),
    });
    return { agendador, enviados, reservas, logs };
  }

  it('manda o resumo da manhã uma vez só, mesmo com vários ciclos', async () => {
    const { agendador, enviados } = montar({ agora: as('07:00') });
    await agendador.executar();
    await agendador.executar();
    expect(enviados).toHaveLength(1);
    expect(enviados[0]?.texto).toContain('Bom dia · ter 08/12');
    expect(enviados[0]?.texto).toContain('• Pagar IPVA');
    expect(enviados[0]?.markup).toBeUndefined();
  });

  it('com o Mini App configurado, o resumo traz o botão para abri-lo', async () => {
    const { agendador, enviados } = montar({ agora: as('07:00'), miniAppUrl: 'https://my-board.exemplo.ts.net/app' });
    await agendador.executar();
    expect(enviados[0]?.markup).toEqual({
      inline_keyboard: [[{ text: '📋 Abrir o My Board', web_app: { url: 'https://my-board.exemplo.ts.net/app' } }]],
    });
  });

  it('o check-in da noite traz os botões Feito, Amanhã e Remover', async () => {
    const { agendador, enviados } = montar({ agora: as('21:30') });
    await agendador.executar();
    expect(enviados[0]?.texto).toContain('Check-in da noite');
    expect(JSON.stringify(enviados[0]?.markup)).toMatch(/f\|n\|.*a\|n\|.*r\|n\|/);
  });

  it('manda para cada chat autorizado', async () => {
    const { agendador, enviados } = montar({ agora: as('07:00'), chats: [111, 222] });
    await agendador.executar();
    expect(enviados.map((e) => e.chat)).toEqual([111, 222]);
  });

  it('se o envio falha, libera a marca e tenta de novo no próximo ciclo, sem afetar os outros chats', async () => {
    const falharEm = new Set([111]);
    const { agendador, enviados, logs } = montar({ agora: as('07:00'), chats: [111, 222], falharEm });
    await agendador.executar();
    expect(enviados.map((e) => e.chat)).toEqual([222]);
    expect(logs[0]).toMatch(/manha de 2026-12-08 para o chat 111 falhou/);

    falharEm.clear();
    await agendador.executar();
    expect(enviados.map((e) => e.chat)).toEqual([222, 111]);
  });

  it('fora do horário não manda nada', async () => {
    const { agendador, enviados } = montar({ agora: as('12:00') });
    await agendador.executar();
    expect(enviados).toEqual([]);
  });
});
