import { type AvisoPlanejado, type EventoAgenda, janelaDaAgenda } from '@my-board/core';
import { describe, expect, it, vi } from 'vitest';
import { type Agenda, agendaDeExemplo, agendaDeHoje, eventosParaAvisos, lerAgenda, type PermissaoAgenda } from '../src/agenda.ts';
import { reagendar } from '../src/avisos/reagendar.ts';
import { criarRepositorioConfiguracoes } from '../src/banco/configuracoes.ts';
import { criarRepositorioIdeias } from '../src/banco/ideias.ts';
import { migrar } from '../src/banco/migracoes.ts';
import { repositorioSemanas } from '../src/banco/semanas.ts';
import { criarRepositorioTarefas } from '../src/banco/tarefas.ts';
import { saldoXp } from '../src/banco/xp.ts';
import { dadosDoRepositorio, dadosEmMemoria } from '../src/dados.ts';
import { bancoEmMemoria } from './apoio/sqlite-node.ts';

const DIA = '2026-12-09';
const FUSO = 'America/Sao_Paulo';
const LIGADA = { ligada: true, ocultos: [] };

/** Instante de um horário de São Paulo (UTC-3) em 9/12. */
const sp = (hora: number, min = 0) => Date.UTC(2026, 11, 9, hora + 3, min);

const EVENTOS: EventoAgenda[] = [
  { id: '1', titulo: 'Reunião', inicio: sp(9), fim: sp(10), diaInteiro: false, calendario: 'trabalho' },
  { id: '2', titulo: 'Aniversário', inicio: Date.UTC(2026, 11, 9), fim: Date.UTC(2026, 11, 10), diaInteiro: true, calendario: 'pessoal' },
  { id: '3', titulo: 'Amanhã', inicio: sp(33), fim: sp(34), diaInteiro: false, calendario: 'pessoal' },
];

function agendaFalsa(permissao: PermissaoAgenda = 'concedida', eventos: EventoAgenda[] = EVENTOS) {
  const ler = vi.fn(async (_de: number, _ate: number) => eventos);
  const agenda: Agenda = {
    permissao: async () => permissao,
    pedirPermissao: async () => permissao,
    calendarios: async () => [],
    eventos: ler,
  };
  return { agenda, ler };
}

describe('lerAgenda', () => {
  it('desligada: nem consulta o calendário', async () => {
    const { agenda, ler } = agendaFalsa();
    expect(await lerAgenda(agenda, { ligada: false, ocultos: [] }, DIA)).toEqual({ estado: 'desligada' });
    expect(ler).not.toHaveBeenCalled();
  });

  it('ligada sem permissão: avisa, sem consultar', async () => {
    const { agenda, ler } = agendaFalsa('negada');
    expect(await lerAgenda(agenda, LIGADA, DIA)).toEqual({ estado: 'sem-permissao' });
    expect(ler).not.toHaveBeenCalled();
  });

  it('lê a janela pedida e tira os calendários ocultos', async () => {
    const { agenda, ler } = agendaFalsa();
    const leitura = await lerAgenda(agenda, { ligada: true, ocultos: ['trabalho'] }, DIA, 7);
    expect(ler).toHaveBeenCalledWith(janelaDaAgenda(DIA, 7).de, janelaDaAgenda(DIA, 7).ate);
    expect(leitura.estado === 'ok' && leitura.eventos.map((e) => e.id)).toEqual(['2', '3']);
  });

  it('falha do plugin não derruba: sem permissão ou falhou', async () => {
    const semPermissao: Agenda = {
      ...agendaFalsa().agenda,
      eventos: () => Promise.reject(Object.assign(new Error('x'), { code: 'SEM_PERMISSAO' })),
    };
    expect(await lerAgenda(semPermissao, LIGADA, DIA)).toEqual({ estado: 'sem-permissao' });
    const quebrada: Agenda = { ...agendaFalsa().agenda, eventos: () => Promise.reject(new Error('cursor')) };
    expect(await lerAgenda(quebrada, LIGADA, DIA)).toEqual({ estado: 'falhou' });
  });
});

describe('agendaDeHoje', () => {
  it('só os eventos do dia, dia todo primeiro', async () => {
    expect(await agendaDeHoje(agendaFalsa().agenda, LIGADA, DIA, FUSO)).toEqual({
      estado: 'ok',
      eventos: [
        { id: '2', titulo: 'Aniversário', hora: null, ate: null, diaInteiro: true },
        { id: '1', titulo: 'Reunião', hora: '09:00', ate: '10:00', diaInteiro: false },
      ],
    });
  });

  it('a agenda de exemplo (navegador) começa sem permissão e mostra três eventos ao ligar', async () => {
    const exemplo = agendaDeExemplo(() => DIA);
    expect(await exemplo.permissao()).toBe('perguntar');
    expect(await exemplo.pedirPermissao()).toBe('concedida');
    const hoje = await agendaDeHoje(exemplo, LIGADA, DIA, Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(hoje.estado === 'ok' && hoje.eventos.map((e) => e.titulo)).toEqual(['Aniversário da Ana', 'Reunião de equipe', 'Academia']);
  });
});

describe('agenda no resumo da manhã', () => {
  const agora = new Date('2026-12-09T09:00:00Z'); // 06:00 em São Paulo
  function avisosFalsos() {
    const planos: (readonly AvisoPlanejado[])[] = [];
    return {
      planos,
      agenda: { permissao: async () => 'concedida' as const, agendar: async (p: readonly AvisoPlanejado[]) => void planos.push(p) },
    };
  }

  it('ligada: os eventos de cada dia entram no resumo daquele dia', async () => {
    const dados = dadosEmMemoria(() => DIA);
    await dados.salvarAvisos({ ...(await dados.avisos()), ligados: true });
    await dados.salvarConfigAgenda(LIGADA);
    const { agenda, planos } = avisosFalsos();
    await reagendar(
      dados,
      agenda,
      agora,
      FUSO,
      eventosParaAvisos(agendaFalsa().agenda, () => dados.configAgenda()),
    );
    const [plano] = planos;
    expect(plano?.[0]).toMatchObject({
      dia: DIA,
      tipo: 'manha',
      corpo: 'Nada vence hoje. ✨ 📅 Dia todo: Aniversário, 09:00–10:00 Reunião',
    });
    expect(plano?.find((a) => a.dia === '2026-12-10' && a.tipo === 'manha')).toMatchObject({
      dia: '2026-12-10',
      tipo: 'manha',
      corpo: 'Nada vence hoje. ✨ 📅 09:00–10:00 Amanhã',
    });
  });

  it('desligada ou sem permissão: o resumo fica como antes', async () => {
    const dados = dadosEmMemoria(() => DIA);
    await dados.salvarAvisos({ ...(await dados.avisos()), ligados: true });
    const { agenda, planos } = avisosFalsos();
    await reagendar(
      dados,
      agenda,
      agora,
      FUSO,
      eventosParaAvisos(agendaFalsa().agenda, () => dados.configAgenda()),
    );
    await dados.salvarConfigAgenda(LIGADA);
    await reagendar(
      dados,
      agenda,
      agora,
      FUSO,
      eventosParaAvisos(agendaFalsa('negada').agenda, () => dados.configAgenda()),
    );
    expect(planos.map((p) => p[0]?.corpo)).toEqual(['Nada vence hoje. ✨', 'Nada vence hoje. ✨']);
  });
});

describe('configuração da agenda', () => {
  it('em memória: desligada, grava e vai no backup (só a configuração, nenhum evento)', async () => {
    const dados = dadosEmMemoria(() => DIA);
    expect(await dados.configAgenda()).toEqual({ ligada: false, ocultos: [] });
    await dados.salvarConfigAgenda({ ligada: true, ocultos: ['7'] });
    const copia = await dados.exportar();
    expect(copia.tabelas.configuracoes).toContainEqual(
      expect.objectContaining({ chave: 'agenda', valor: '{"ligada":true,"ocultos":["7"]}' }),
    );
    const outro = dadosEmMemoria(() => DIA);
    await outro.restaurar(copia);
    expect(await outro.configAgenda()).toEqual({ ligada: true, ocultos: ['7'] });
  });

  it('no banco: desligada até ligar; valor estranho volta ao padrão', async () => {
    const { banco } = bancoEmMemoria();
    await migrar(banco);
    const relogio = { agora: () => new Date(Date.UTC(2026, 11, 9, 12)), dia: () => DIA };
    const configuracoes = criarRepositorioConfiguracoes(banco, relogio);
    const dados = dadosDoRepositorio(
      {
        tarefas: criarRepositorioTarefas(banco, relogio),
        ideias: criarRepositorioIdeias(banco, relogio),
        configuracoes,
        backup: { exportar: async () => Promise.reject(new Error('não usado')), restaurar: async () => {} },
        xp: { saldo: (dia: string) => saldoXp(banco, dia) },
        semanas: repositorioSemanas(banco),
      },
      () => DIA,
    );
    expect(await dados.configAgenda()).toEqual({ ligada: false, ocultos: [] });
    await dados.salvarConfigAgenda({ ligada: true, ocultos: ['3'] });
    expect(await dados.configAgenda()).toEqual({ ligada: true, ocultos: ['3'] });
    await configuracoes.gravar('agenda', 'lixo');
    expect(await dados.configAgenda()).toEqual({ ligada: false, ocultos: [] });
  });
});
