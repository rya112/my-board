import type { Proposta, ResultadoIa } from '@my-board/core';
import { describe, expect, it, vi } from 'vitest';
import { criarRepositorioConfiguracoes } from '../src/banco/configuracoes.ts';
import { criarRepositorioIdeias } from '../src/banco/ideias.ts';
import { migrar } from '../src/banco/migracoes.ts';
import { repositorioSemanas } from '../src/banco/semanas.ts';
import { criarRepositorioTarefas } from '../src/banco/tarefas.ts';
import { saldoXp } from '../src/banco/xp.ts';
import { type Dados, dadosDoRepositorio, dadosEmMemoria } from '../src/dados.ts';
import { type Ia, interpretarCaptura, semIa } from '../src/ia.ts';
import { bancoEmMemoria } from './apoio/sqlite-node.ts';

const DIA = '2026-12-09';
const daIa: Proposta = {
  tipo: 'tarefa',
  titulo: 'Academia',
  data: '2026-12-14',
  hora: '07:00',
  esforco: 'M',
  recorrencia: { tipo: 'semanal', dias: ['seg', 'qua'] },
};

/** Uma IA de mentira: responde `resultado` e conta os pedidos. */
function iaFalsa(resultado: ResultadoIa, comChave = true) {
  const interpretar = vi.fn(async (_texto: string, _hoje: string) => resultado);
  const ia: Ia = {
    disponivel: true,
    temChave: async () => comChave,
    salvarChave: async () => {},
    apagarChave: async () => {},
    interpretar,
  };
  return { ia, interpretar };
}

async function ligada(dados: Dados, limiteDiario = 30) {
  await dados.salvarConfigIa({ ligada: true, limiteDiario });
  return dados;
}

describe('interpretarCaptura', () => {
  it('desligada (o padrão) ou no navegador: regras locais, sem pedido e sem aviso', async () => {
    const dados = dadosEmMemoria(() => DIA);
    const { ia, interpretar } = iaFalsa({ ok: true, proposta: daIa });
    const r = await interpretarCaptura('pagar IPVA sexta', DIA, ia, dados);
    expect(r).toMatchObject({ daIa: false, aviso: null, proposta: { titulo: 'Pagar IPVA', data: '2026-12-11' } });
    expect(interpretar).not.toHaveBeenCalled();
    await ligada(dados);
    expect(await interpretarCaptura('pagar IPVA sexta', DIA, semIa, dados)).toMatchObject({ daIa: false, aviso: null });
  });

  it('ligada: usa a proposta da IA e conta o pedido', async () => {
    const dados = await ligada(dadosEmMemoria(() => DIA));
    const { ia, interpretar } = iaFalsa({ ok: true, proposta: daIa });
    expect(await interpretarCaptura('academia seg e qua às 7', DIA, ia, dados)).toEqual({ proposta: daIa, daIa: true, aviso: null });
    expect(interpretar).toHaveBeenCalledWith('academia seg e qua às 7', DIA);
    expect(await dados.pedidosIaHoje()).toBe(1);
  });

  it('falha da IA: regras locais, com o motivo', async () => {
    const dados = await ligada(dadosEmMemoria(() => DIA));
    const { ia } = iaFalsa({ ok: false, motivo: 'chave' });
    const r = await interpretarCaptura('pagar IPVA sexta', DIA, ia, dados);
    expect(r).toMatchObject({ daIa: false, proposta: { titulo: 'Pagar IPVA' } });
    expect(r?.aviso).toBe('A Anthropic recusou a chave da IA. Confira a chave em IA. Usei as regras do aparelho.');
  });

  it('sem chave: avisa e não pede', async () => {
    const dados = await ligada(dadosEmMemoria(() => DIA));
    const { ia, interpretar } = iaFalsa({ ok: true, proposta: daIa }, false);
    const r = await interpretarCaptura('pagar IPVA sexta', DIA, ia, dados);
    expect(r?.aviso).toContain('falta a chave');
    expect(interpretar).not.toHaveBeenCalled();
  });

  it('limite diário: depois dele, só regras locais até o dia seguinte', async () => {
    let dia = DIA;
    const dados = await ligada(
      dadosEmMemoria(() => dia),
      2,
    );
    const { ia, interpretar } = iaFalsa({ ok: false, motivo: 'rede' });
    await interpretarCaptura('a', dia, ia, dados);
    await interpretarCaptura('b', dia, ia, dados);
    const r = await interpretarCaptura('c', dia, ia, dados);
    expect(r?.aviso).toBe('A IA chegou ao limite de 2 pedidos de hoje. Usei as regras do aparelho.');
    expect(interpretar).toHaveBeenCalledTimes(2);
    dia = '2026-12-10';
    await interpretarCaptura('d', dia, ia, dados);
    expect(interpretar).toHaveBeenCalledTimes(3);
  });
});

describe('configuração da IA no banco', () => {
  async function aparelho() {
    const { banco } = bancoEmMemoria();
    await migrar(banco);
    let n = 0;
    const relogio = { agora: () => new Date(Date.UTC(2026, 11, 9, 12)), dia: () => DIA };
    const novoId = () => `id-${++n}`;
    return dadosDoRepositorio(
      {
        tarefas: criarRepositorioTarefas(banco, relogio, novoId),
        ideias: criarRepositorioIdeias(banco, relogio, novoId),
        configuracoes: criarRepositorioConfiguracoes(banco, relogio),
        backup: { exportar: async () => Promise.reject(new Error('não usado')), restaurar: async () => {} },
        xp: { saldo: (dia: string) => saldoXp(banco, dia) },
        semanas: repositorioSemanas(banco),
      },
      () => DIA,
    );
  }

  it('começa desligada; grava, recusa limite inválido e conta os pedidos do dia', async () => {
    const dados = await aparelho();
    expect(await dados.configIa()).toEqual({ ligada: false, limiteDiario: 30 });
    await dados.salvarConfigIa({ ligada: true, limiteDiario: 5 });
    expect(await dados.configIa()).toEqual({ ligada: true, limiteDiario: 5 });
    await expect(dados.salvarConfigIa({ ligada: true, limiteDiario: 0 })).rejects.toThrow('limite diário');
    expect(await dados.pedidosIaHoje()).toBe(0);
    await dados.registrarPedidoIa();
    await dados.registrarPedidoIa();
    expect(await dados.pedidosIaHoje()).toBe(2);
  });
});
