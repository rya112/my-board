import type { BlocoRotina, EventoAgenda } from '@my-board/core';
import { describe, expect, it, vi } from 'vitest';
import type { Agenda } from '../src/agenda.ts';
import { comReagendamento, MUDAM_ROTINA } from '../src/avisos/reagendar.ts';
import { criarRepositorioConfiguracoes } from '../src/banco/configuracoes.ts';
import { criarRepositorioIdeias } from '../src/banco/ideias.ts';
import { migrar } from '../src/banco/migracoes.ts';
import { repositorioSemanas } from '../src/banco/semanas.ts';
import { criarRepositorioTarefas } from '../src/banco/tarefas.ts';
import { saldoXp } from '../src/banco/xp.ts';
import { dadosDoRepositorio, dadosEmMemoria } from '../src/dados.ts';
import { rotinaDeExemplo, sincronizarRotina, somarRodadas } from '../src/rotina.ts';
import { bancoEmMemoria } from './apoio/sqlite-node.ts';

const FUSO = 'America/Sao_Paulo';
const HOJE = '2026-12-07'; // segunda
/** 08:00 em São Paulo. */
const AGORA = new Date('2026-12-07T11:00:00Z');

const POS: BlocoRotina = { id: 'pos', titulo: 'Pós', repete: { tipo: 'dias_uteis' }, hora: '20:00', duracao: 60 };
const CAFE: BlocoRotina = { id: 'cafe', titulo: 'Café', repete: { tipo: 'diaria' }, hora: '07:00', duracao: 15 };

function agendaCom(eventos: EventoAgenda[] = []): Agenda {
  return {
    permissao: async () => 'concedida',
    pedirPermissao: async () => 'concedida',
    calendarios: async () => [],
    eventos: async () => eventos,
  };
}

async function montar(blocos: BlocoRotina[] = [POS], agenda = agendaCom()) {
  const dados = dadosEmMemoria(() => HOJE);
  const calendario = rotinaDeExemplo();
  await calendario.pedirPermissao();
  await dados.salvarConfigRotina({ ligada: true, blocos });
  const sincronizar = (agora = AGORA) => sincronizarRotina({ dados, calendario, agenda, hoje: HOJE, agora, fuso: FUSO });
  return { dados, calendario, sincronizar };
}

describe('sincronizarRotina', () => {
  it('desligada ou sem permissão: não mexe no calendário', async () => {
    const dados = dadosEmMemoria(() => HOJE);
    const calendario = rotinaDeExemplo();
    const aplicar = vi.spyOn(calendario, 'aplicar');
    const args = { dados, calendario, agenda: agendaCom(), hoje: HOJE, agora: AGORA, fuso: FUSO };
    await dados.salvarConfigRotina({ ligada: false, blocos: [POS] });
    expect(await sincronizarRotina(args)).toEqual({ estado: 'desligada' });
    await dados.salvarConfigRotina({ ligada: true, blocos: [POS] });
    expect(await sincronizarRotina(args)).toEqual({ estado: 'sem-permissao' });
    expect(aplicar).not.toHaveBeenCalled();
  });

  it('cria oito semanas de eventos; de novo, nada muda (sem duplicar)', async () => {
    const { calendario, sincronizar } = await montar();
    // 8 semanas × 5 dias úteis.
    expect(await sincronizar()).toEqual({ estado: 'ok', eventos: 40, criados: 40, apagados: 0 });
    expect(await sincronizar()).toEqual({ estado: 'ok', eventos: 40, criados: 0, apagados: 0 });
    expect(calendario.comoAgenda()).toHaveLength(40);
    expect(new Date(calendario.comoAgenda()[0]?.inicio ?? 0).toISOString()).toBe('2026-12-07T23:00:00.000Z');
  });

  it('mudar um bloco troca só os eventos dele', async () => {
    const { dados, calendario, sincronizar } = await montar([POS, CAFE]);
    await sincronizar();
    const cafes = calendario
      .comoAgenda()
      .filter((e) => e.titulo === 'Café')
      .map((e) => e.id);
    await dados.salvarConfigRotina({ ligada: true, blocos: [{ ...POS, hora: '19:30' }, CAFE] });
    expect(await sincronizar()).toMatchObject({ criados: 40, apagados: 40 });
    const depois = calendario.comoAgenda();
    expect(depois.filter((e) => e.titulo === 'Café').map((e) => e.id)).toEqual(cafes);
    expect(depois.filter((e) => e.titulo === 'Pós')).toHaveLength(40);
  });

  it('o que já começou fica como está', async () => {
    const { dados, calendario, sincronizar } = await montar([CAFE]);
    await sincronizar(new Date('2026-12-07T09:00:00Z')); // 06:00: o café de hoje ainda vem
    expect(calendario.comoAgenda()).toHaveLength(56);
    await dados.salvarConfigRotina({ ligada: true, blocos: [] });
    // 08:00: o café de hoje (07:00) já passou e fica no calendário.
    expect(await sincronizar()).toMatchObject({ eventos: 0, apagados: 55 });
    expect(calendario.comoAgenda().map((e) => new Date(e.inicio).toISOString())).toEqual(['2026-12-07T10:00:00.000Z']);
  });

  it('férias dos avisos e evento "Férias" da agenda ligada suspendem a rotina', async () => {
    const ferias: EventoAgenda = {
      id: 'f',
      titulo: 'Férias 🏖️',
      inicio: Date.parse('2026-12-14T00:00:00Z'),
      fim: Date.parse('2026-12-19T00:00:00Z'),
      diaInteiro: true,
      calendario: 'pessoal',
    };
    const { dados, sincronizar } = await montar([POS], agendaCom([ferias]));
    // Agenda desligada: o evento "Férias" não é lido.
    expect(await sincronizar()).toMatchObject({ eventos: 40 });
    await dados.salvarConfigAgenda({ ligada: true, ocultos: [] });
    expect(await sincronizar()).toMatchObject({ eventos: 35, apagados: 5 });
    await dados.salvarAvisos({ ...(await dados.avisos()), ferias: { de: '2026-12-21', ate: '2026-12-25' } });
    expect(await sincronizar()).toMatchObject({ eventos: 30, apagados: 5 });
  });

  it('falha do calendário vira mensagem, sem lançar', async () => {
    const { calendario, sincronizar } = await montar();
    vi.spyOn(calendario, 'aplicar').mockRejectedValueOnce(new Error('provedor ocupado'));
    expect(await sincronizar()).toEqual({ estado: 'falhou', erro: 'provedor ocupado' });
    vi.spyOn(calendario, 'aplicar').mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'SEM_PERMISSAO' }));
    expect(await sincronizar()).toEqual({ estado: 'sem-permissao' });
  });

  it('desligar apaga o calendário', async () => {
    const { calendario, sincronizar } = await montar();
    await sincronizar();
    await calendario.apagar();
    expect(calendario.comoAgenda()).toEqual([]);
  });
});

describe('configuração da rotina', () => {
  it('em memória: recusa bloco inválido e vai no backup', async () => {
    const dados = dadosEmMemoria(() => HOJE);
    expect(await dados.configRotina()).toEqual({ ligada: false, blocos: [] });
    await expect(dados.salvarConfigRotina({ ligada: false, blocos: [{ ...POS, hora: '25:00' }] })).rejects.toThrow('formato 20:00');
    await dados.salvarConfigRotina({ ligada: true, blocos: [POS] });
    const outro = dadosEmMemoria(() => HOJE);
    await outro.restaurar(await dados.exportar());
    expect(await outro.configRotina()).toEqual({ ligada: true, blocos: [POS] });
  });

  it('no banco', async () => {
    const { banco } = bancoEmMemoria();
    await migrar(banco);
    const relogio = { agora: () => new Date(Date.UTC(2026, 11, 7, 12)), dia: () => HOJE };
    const dados = dadosDoRepositorio(
      {
        tarefas: criarRepositorioTarefas(banco, relogio),
        ideias: criarRepositorioIdeias(banco, relogio),
        configuracoes: criarRepositorioConfiguracoes(banco, relogio),
        backup: { exportar: async () => Promise.reject(new Error('não usado')), restaurar: async () => {} },
        xp: { saldo: (dia: string) => saldoXp(banco, dia) },
        semanas: repositorioSemanas(banco),
      },
      () => HOJE,
    );
    expect(await dados.configRotina()).toEqual({ ligada: false, blocos: [] });
    await dados.salvarConfigRotina({ ligada: false, blocos: [POS, CAFE] });
    expect(await dados.configRotina()).toEqual({ ligada: false, blocos: [POS, CAFE] });
    await expect(dados.salvarConfigRotina({ ligada: false, blocos: [{ ...POS, titulo: ' ' }] })).rejects.toThrow('Dê um nome');
  });

  it('mudar a rotina, as férias ou a agenda dispara a sincronização; tarefas não', async () => {
    const disparar = vi.fn();
    const dados = comReagendamento(
      dadosEmMemoria(() => HOJE),
      disparar,
      MUDAM_ROTINA,
    );
    await dados.criar({ titulo: 'x', prazo: HOJE });
    expect(disparar).not.toHaveBeenCalled();
    await dados.salvarConfigRotina({ ligada: false, blocos: [POS] });
    await dados.salvarAvisos(await dados.avisos());
    await dados.salvarConfigAgenda({ ligada: true, ocultos: [] });
    expect(disparar).toHaveBeenCalledTimes(3);
  });
});

describe('somarRodadas', () => {
  it('soma as mudanças; o estado e o total são os da última', () => {
    expect(somarRodadas([])).toBeNull();
    expect(
      somarRodadas([
        { estado: 'ok', eventos: 40, criados: 40, apagados: 40 },
        { estado: 'ok', eventos: 40, criados: 0, apagados: 0 },
      ]),
    ).toEqual({ estado: 'ok', eventos: 40, criados: 40, apagados: 40 });
    expect(somarRodadas([{ estado: 'ok', eventos: 1, criados: 1, apagados: 0 }, { estado: 'sem-permissao' }])).toEqual({
      estado: 'sem-permissao',
    });
  });
});
