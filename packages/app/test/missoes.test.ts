import type { ConteudoBackup } from '@my-board/core';
import { describe, expect, it } from 'vitest';
import { exportarBanco, restaurarBanco } from '../src/banco/backup.ts';
import { criarRepositorioConfiguracoes } from '../src/banco/configuracoes.ts';
import { criarRepositorioIdeias } from '../src/banco/ideias.ts';
import { converterBackup, MIGRACOES, migrar } from '../src/banco/migracoes.ts';
import { repositorioSemanas } from '../src/banco/semanas.ts';
import { criarRepositorioTarefas } from '../src/banco/tarefas.ts';
import { repositorioXp } from '../src/banco/xp.ts';
import { type Dados, dadosDoRepositorio, dadosEmMemoria } from '../src/dados.ts';
import { bancoEmMemoria } from './apoio/sqlite-node.ts';

const HOJE = '2026-12-10';

function relogioDeTeste() {
  let instante = Date.UTC(2026, 11, 10, 12);
  let dia = HOJE;
  return {
    agora: () => new Date(instante),
    dia: () => dia,
    andar(minutos: number) {
      instante += minutos * 60_000;
    },
    mudarDia(novo: string) {
      dia = novo;
    },
  };
}

async function noBanco() {
  const { banco, db } = bancoEmMemoria();
  await migrar(banco);
  const relogio = relogioDeTeste();
  let n = 0;
  const novoId = () => `id-${++n}`;
  const dados = dadosDoRepositorio(
    {
      tarefas: criarRepositorioTarefas(banco, relogio, novoId),
      ideias: criarRepositorioIdeias(banco, relogio, novoId),
      configuracoes: criarRepositorioConfiguracoes(banco, relogio),
      backup: { exportar: () => exportarBanco(banco, relogio.agora()), restaurar: (c) => restaurarBanco(banco, c) },
      xp: repositorioXp(banco, relogio, novoId),
      semanas: repositorioSemanas(banco),
    },
    relogio.dia,
  );
  return { dados, relogio, db };
}

async function emMemoria() {
  const relogio = relogioDeTeste();
  return { dados: dadosEmMemoria(relogio.dia, [], relogio.agora), relogio, db: null };
}

/** Conclui `quantas` tarefas G (20 XP cada) no dia do relógio. */
async function ganhar(dados: Dados, relogio: ReturnType<typeof relogioDeTeste>, quantas: number) {
  for (let i = 0; i < quantas; i++) {
    const titulo = `Tarefa ${relogio.dia()} ${i}`;
    await dados.confirmar({ tipo: 'tarefa', titulo, data: relogio.dia(), hora: null, esforco: 'G', recorrencia: null });
    const t = (await dados.hoje()).abertas.find((x) => x.titulo === titulo);
    relogio.andar(10);
    await dados.concluir(t?.id ?? '');
  }
}

describe.each([
  ['banco', noBanco],
  ['memória', emMemoria],
] as const)('Missões (%s)', (_, montar) => {
  it('vêm com as três do plano e valem uma vez por semana', async () => {
    const { dados } = await montar();
    expect((await dados.missoes()).map((m) => m.id)).toEqual(['peca', 'metricas', 'pos']);
    expect(await dados.missoesDaSemana()).toEqual({ semana: '2026-12-07', feitas: [] });
    expect(await dados.marcarMissao('peca')).toBe(50);
    expect(await dados.marcarMissao('pos')).toBe(50);
    await expect(dados.marcarMissao('peca')).rejects.toThrow('já foi marcada');
    expect(await dados.missoesDaSemana()).toEqual({ semana: '2026-12-07', feitas: ['peca', 'pos'] });
    expect(await dados.saldoXp()).toEqual({ hoje: 100, total: 100 });
    await expect(dados.marcarMissao('nao-existe')).rejects.toThrow('não existe');
  });

  it('desmarcar estorna no dia em que entrou; marcar de novo rende de novo', async () => {
    const { dados, relogio } = await montar();
    await dados.marcarMissao('peca');
    relogio.mudarDia('2026-12-11');
    await dados.desmarcarMissao('peca');
    expect((await dados.missoesDaSemana()).feitas).toEqual([]);
    expect(await dados.resumoXp(HOJE, HOJE)).toMatchObject({ periodo: 0, ganho: 0 });
    await expect(dados.desmarcarMissao('peca')).rejects.toThrow('não está marcada');
    await dados.marcarMissao('peca');
    expect(await dados.resumoXp('2026-12-07', '2026-12-13')).toMatchObject({ ganho: 50, periodo: 50 });
  });

  it('a semana seguinte começa sem nada marcado', async () => {
    const { dados, relogio } = await montar();
    await dados.marcarMissao('peca');
    relogio.mudarDia('2026-12-14');
    expect(await dados.missoesDaSemana()).toEqual({ semana: '2026-12-14', feitas: [] });
    expect(await dados.marcarMissao('peca')).toBe(50);
    expect((await dados.resumoXp('2026-12-07', '2026-12-20')).ganho).toBe(100);
  });

  it('o XP extra não come o teto do dia das tarefas', async () => {
    const { dados, relogio } = await montar();
    await dados.salvarConfigXp({ ...(await dados.configXp()), tetoDiario: 40 });
    await dados.marcarMissao('peca');
    await ganhar(dados, relogio, 2);
    expect(await dados.saldoXp()).toEqual({ hoje: 90, total: 90 });
  });

  it('com o XP desligado, marca sem render', async () => {
    const { dados } = await montar();
    await dados.salvarConfigXp({ ...(await dados.configXp()), ligado: false });
    expect(await dados.marcarMissao('metricas')).toBe(0);
    expect((await dados.missoesDaSemana()).feitas).toEqual(['metricas']);
    expect(await dados.saldoXp()).toEqual({ hoje: 0, total: 0 });
  });

  it('salvar valida; lista vazia fica vazia; backup leva missões e marcações', async () => {
    const { dados } = await montar();
    await expect(dados.salvarMissoes([{ id: 'x', nome: '', xp: 1 }])).rejects.toThrow('precisa de um nome');
    await dados.salvarMissoes([{ id: 'peca', nome: '  Peça publicada ', xp: 70 }]);
    expect(await dados.missoes()).toEqual([{ id: 'peca', nome: 'Peça publicada', xp: 70 }]);
    await dados.marcarMissao('peca');
    const copia = await dados.exportar();
    const outro = await montar();
    await outro.dados.restaurar(copia);
    expect(await outro.dados.missoes()).toEqual([{ id: 'peca', nome: 'Peça publicada', xp: 70 }]);
    expect((await outro.dados.missoesDaSemana()).feitas).toEqual(['peca']);
    expect((await outro.dados.saldoXp()).total).toBe(70);
    await outro.dados.salvarMissoes([]);
    expect(await outro.dados.missoes()).toEqual([]);
  });
});

describe('Missões no banco', () => {
  it('marcar e desmarcar são lançamentos com missao_id e a semana em ocorrencia', async () => {
    const { dados, db } = await noBanco();
    await dados.marcarMissao('peca');
    await dados.desmarcarMissao('peca');
    expect(db.prepare(`select motivo, pontos, ocorrencia, missao_id, descricao from xp_lancamentos order by rowid`).all()).toEqual([
      { motivo: 'missao', pontos: 50, ocorrencia: '2026-12-07', missao_id: 'peca', descricao: 'Peça da semana publicada' },
      { motivo: 'missao-estorno', pontos: -50, ocorrencia: '2026-12-07', missao_id: 'peca', descricao: 'Peça da semana publicada' },
    ]);
  });

  it('backup do esquema 4 restaura sem missões marcadas', async () => {
    const antigo: ConteudoBackup = {
      app: 'my-board',
      esquema: 4,
      exportadoEm: '2026-12-01T00:00:00.000Z',
      tabelas: { tarefas: [], conclusoes: [], xp_lancamentos: [], semanas: [], ideias: [], configuracoes: [] },
    };
    expect(converterBackup(antigo, MIGRACOES.length).esquema).toBe(5);
    const { dados } = await noBanco();
    await dados.restaurar(antigo);
    expect((await dados.missoesDaSemana()).feitas).toEqual([]);
  });
});
