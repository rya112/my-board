import type { ActionPerformed } from '@capacitor/local-notifications';
import { type AvisoPlanejado, ID_AVISOS_MIN } from '@my-board/core';
import { describe, expect, it, vi } from 'vitest';
import { executarAcao } from '../src/avisos/acoes.ts';
import { instanteLocal, lerAcao, notificacaoDoAviso } from '../src/avisos/notificacoes.ts';
import { type Agenda, coalescer, comReagendamento, reagendar } from '../src/avisos/reagendar.ts';
import { dadosEmMemoria } from '../src/dados.ts';
import type { Tarefa } from '../src/tipos.ts';

const DIA = '2026-12-09';
const t = (id: string, prazo: string | null, titulo = id): Tarefa => ({ id, titulo, esforco: 'M', prazo });

const aviso = (mudancas: Partial<AvisoPlanejado> = {}): AvisoPlanejado => ({
  id: ID_AVISOS_MIN,
  tipo: 'manha',
  dia: DIA,
  hora: '07:00',
  titulo: 'Bom dia',
  corpo: 'corpo',
  linhas: ['a', 'b'],
  acoes: null,
  tarefaId: null,
  ...mudancas,
});

const evento = (actionId: string, extra: unknown): ActionPerformed => ({ actionId, notification: { id: 1, title: '', body: '', extra } });

describe('notificações', () => {
  it('horário no fuso do aparelho', () => {
    const d = instanteLocal('2026-12-09', '07:05');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 9, 7, 5]);
  });

  it('aviso vira notificação com texto expandido, canal, botões e extra', () => {
    expect(notificacaoDoAviso(aviso())).toMatchObject({
      id: ID_AVISOS_MIN,
      title: 'Bom dia',
      body: 'corpo',
      largeBody: 'a\nb',
      channelId: 'avisos',
      schedule: { at: instanteLocal(DIA, '07:00'), allowWhileIdle: true },
      extra: { aviso: 'manha', dia: DIA, tarefaId: null },
    });
    expect(notificacaoDoAviso(aviso()).actionTypeId).toBeUndefined();
    expect(notificacaoDoAviso(aviso({ acoes: 'tarefa', tarefaId: 'x' })).actionTypeId).toBe('myboard-tarefa');
    expect(notificacaoDoAviso(aviso({ tipo: 'noite', acoes: 'adiar-todas' })).actionTypeId).toBe('myboard-adiar-todas');
  });

  it('lê só os botões dos avisos', () => {
    const extra = { aviso: 'noite', dia: DIA, tarefaId: 'x' };
    expect(lerAcao(evento('concluir', extra))).toEqual({ tipo: 'concluir', tarefaId: 'x' });
    expect(lerAcao(evento('adiar', extra))).toEqual({ tipo: 'adiar', tarefaId: 'x' });
    expect(lerAcao(evento('adiar-todas', { ...extra, tarefaId: null }))).toEqual({ tipo: 'adiar-todas' });
    expect(lerAcao(evento('tap', extra))).toBeNull();
    expect(lerAcao(evento('concluir', { ...extra, tarefaId: null }))).toBeNull();
    expect(lerAcao(evento('concluir', { aviso: 'outro', tarefaId: 'x' }))).toBeNull();
    expect(lerAcao(evento('concluir', undefined))).toBeNull();
  });
});

describe('botões das notificações', () => {
  it('concluir, e desfazer reabre', async () => {
    const dados = dadosEmMemoria(() => DIA, [t('a', DIA, 'Pagar IPVA')]);
    const r = await executarAcao(dados, { tipo: 'concluir', tarefaId: 'a' });
    expect(r.texto).toBe('Concluída: Pagar IPVA · +10 XP');
    expect((await dados.hoje()).feitas.map((x) => x.id)).toEqual(['a']);
    await r.desfazer?.();
    expect((await dados.hoje()).abertas.map((x) => x.id)).toEqual(['a']);
  });

  it('adiar para o amanhã de hoje (mesmo se a notificação é velha), e desfazer volta o prazo', async () => {
    const dados = dadosEmMemoria(() => DIA, [t('a', '2026-12-07'), t('s', null)]);
    const r = await executarAcao(dados, { tipo: 'adiar', tarefaId: 'a' });
    expect((await dados.hoje()).proximas).toEqual([t('a', '2026-12-10')]);
    await r.desfazer?.();
    expect((await dados.hoje()).abertas).toEqual([t('a', '2026-12-07')]);
    // Sem prazo: adiar dá prazo amanhã; desfazer tira de novo.
    const s = await executarAcao(dados, { tipo: 'adiar', tarefaId: 's' });
    await s.desfazer?.();
    expect((await dados.hoje()).semPrazo).toEqual([t('s', null)]);
  });

  it('adiar todas: pergunta com a contagem antes; só as que vencem até hoje; desfazer devolve cada prazo', async () => {
    const dados = dadosEmMemoria(() => DIA, [t('a', '2026-12-08'), t('b', DIA), t('c', '2026-12-20')]);
    const pergunta = await executarAcao(dados, { tipo: 'adiar-todas' });
    expect(pergunta.texto).toBe('Adiar 2 tarefas para amanhã? “a”, “b”');
    expect(pergunta.confirmar?.botao).toBe('Adiar todas');
    expect(pergunta.desfazer).toBeUndefined();
    // Ainda nada mudou.
    expect((await dados.hoje()).abertas.map((x) => x.id)).toEqual(['a', 'b']);
    const r = (await pergunta.confirmar?.executar()) ?? { texto: '' };
    expect(r.texto).toBe('2 tarefas adiadas para amanhã.');
    expect((await dados.hoje()).abertas).toEqual([]);
    await r.desfazer?.();
    expect((await dados.hoje()).abertas.map((x) => [x.id, x.prazo])).toEqual([
      ['a', '2026-12-08'],
      ['b', DIA],
    ]);
    expect(
      await executarAcao(
        dadosEmMemoria(() => DIA),
        { tipo: 'adiar-todas' },
      ),
    ).toEqual({ texto: 'Nada em aberto para adiar.' });
  });

  it('adiar todas: o que mudou entre a pergunta e o toque fica de fora', async () => {
    const dados = dadosEmMemoria(() => DIA, [t('a', DIA), t('b', DIA)]);
    const pergunta = await executarAcao(dados, { tipo: 'adiar-todas' });
    await dados.concluir('a');
    await dados.criar({ titulo: 'nova', prazo: DIA });
    const r = (await pergunta.confirmar?.executar()) ?? { texto: '' };
    expect(r.texto).toBe('Adiada para amanhã: b');
    expect((await dados.hoje()).abertas.map((x) => x.titulo)).toEqual(['nova']);
    await dados.adiar('b', DIA);
    await dados.reabrir('a');
    await dados.concluir('a');
    await dados.concluir('b');
    expect(await pergunta.confirmar?.executar()).toEqual({ texto: 'Essas tarefas já não estão em aberto.' });
  });

  it('tarefa que já não está aberta: só avisa', async () => {
    const dados = dadosEmMemoria(() => DIA, [t('a', DIA)]);
    await dados.concluir('a');
    expect(await executarAcao(dados, { tipo: 'concluir', tarefaId: 'a' })).toEqual({ texto: 'Essa tarefa já não está aberta.' });
    expect(await executarAcao(dados, { tipo: 'adiar', tarefaId: 'nao-existe' })).toEqual({ texto: 'Essa tarefa já não está aberta.' });
  });
});

describe('reagendar', () => {
  function agendaFalsa(permissao: 'concedida' | 'negada' = 'concedida') {
    const planos: (readonly AvisoPlanejado[])[] = [];
    const agenda: Agenda = { permissao: async () => permissao, agendar: async (p) => void planos.push(p) };
    return { agenda, planos };
  }
  // 06:00 em São Paulo.
  const agora = new Date('2026-12-09T09:00:00Z');
  const fuso = 'America/Sao_Paulo';

  it('desligados ou sem permissão: desarma tudo', async () => {
    const dados = dadosEmMemoria(() => DIA, [t('a', DIA)]);
    const { agenda, planos } = agendaFalsa();
    expect(await reagendar(dados, agenda, agora, fuso)).toBe(0);
    await dados.salvarAvisos({ ...(await dados.avisos()), ligados: true });
    const negada = agendaFalsa('negada');
    expect(await reagendar(dados, negada.agenda, agora, fuso)).toBe(0);
    expect([...planos, ...negada.planos]).toEqual([[], []]);
  });

  it('ligados: agenda o plano das tarefas abertas (com as próximas)', async () => {
    const dados = dadosEmMemoria(() => DIA, [t('a', DIA, 'Hoje'), t('b', '2026-12-10', 'Amanhã')]);
    await dados.salvarAvisos({ ...(await dados.avisos()), ligados: true });
    const { agenda, planos } = agendaFalsa();
    const n = await reagendar(dados, agenda, agora, fuso);
    expect(n).toBe(28);
    const [plano] = planos;
    expect(plano?.[0]).toMatchObject({ dia: DIA, tipo: 'manha', corpo: '1 para hoje: Hoje' });
    expect(plano?.[2]).toMatchObject({ dia: '2026-12-10', tipo: 'manha', corpo: '2 para hoje, 1 atrasada: Hoje, Amanhã' });
  });

  it('cada mudança dispara; ler não dispara', async () => {
    const disparar = vi.fn();
    const dados = comReagendamento(
      dadosEmMemoria(() => DIA, [t('a', DIA)]),
      disparar,
    );
    await dados.hoje();
    await dados.avisos();
    expect(disparar).not.toHaveBeenCalled();
    await dados.adiar('a');
    await dados.criar({ titulo: 'Nova', prazo: DIA });
    await dados.salvarAvisos(await dados.avisos());
    expect(disparar).toHaveBeenCalledTimes(3);
    // Mudança que falha não dispara.
    await expect(dados.concluir('nao-existe')).rejects.toThrow();
    expect(disparar).toHaveBeenCalledTimes(3);
  });

  it('coalescer: pedidos durante uma rodada viram uma só rodada depois; erro não trava', async () => {
    let rodadas = 0;
    let liberar: () => void = () => {};
    const falhas: unknown[] = [];
    const disparar = coalescer(
      () =>
        new Promise<void>((ok, erro) => {
          rodadas++;
          if (rodadas === 1) liberar = ok;
          else erro(new Error('falhou'));
        }),
      (e) => falhas.push(e),
    );
    const primeira = disparar();
    void disparar();
    void disparar();
    liberar();
    await primeira;
    expect(rodadas).toBe(2);
    expect(falhas).toHaveLength(1);
    await disparar();
    expect(rodadas).toBe(3);
  });
});
