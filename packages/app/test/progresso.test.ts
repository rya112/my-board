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

const LIVRO = { id: 'r-livro', nome: 'Um livro', custo: 100 };

describe.each([
  ['banco', noBanco],
  ['memória', emMemoria],
] as const)('Progresso (%s)', (_, montar) => {
  it('o resumo separa o ganho (nível) do saldo (loja) e do XP da semana', async () => {
    const { dados, relogio } = await montar();
    relogio.mudarDia('2026-12-04'); // semana passada
    await ganhar(dados, relogio, 2);
    relogio.mudarDia(HOJE);
    await ganhar(dados, relogio, 3);
    expect(await dados.resumoXp('2026-12-07', '2026-12-13')).toEqual({ ganho: 100, saldo: 100, periodo: 60 });
  });

  it('a loja valida, resgata como lançamento negativo e guarda o histórico', async () => {
    const { dados, relogio } = await montar();
    await expect(dados.salvarRecompensas([{ ...LIVRO, custo: 0 }])).rejects.toThrow(/vai de 1/);
    await dados.salvarRecompensas([
      { ...LIVRO, nome: '  Um livro  ' },
      { id: 'r-cinema', nome: 'Cinema', custo: 500 },
    ]);
    expect((await dados.recompensas())[0]?.nome).toBe('Um livro');

    await ganharSeis(dados, relogio);
    const feito = await dados.resgatar('r-livro');
    expect(feito).toMatchObject({ dia: HOJE, nome: 'Um livro', custo: 100 });
    // O saldo cai; o ganho (nível) e o XP de hoje não.
    expect(await dados.resumoXp(HOJE, HOJE)).toEqual({ ganho: 120, saldo: 20, periodo: 120 });
    expect(await dados.saldoXp()).toEqual({ hoje: 120, total: 20 });

    await expect(dados.resgatar('r-livro')).rejects.toThrow('Faltam 80 XP.');
    await expect(dados.resgatar('r-cinema')).rejects.toThrow('Faltam 480 XP.');
    await expect(dados.resgatar('nao-existe')).rejects.toThrow('não existe');

    // Renomear não muda o passado.
    await dados.salvarRecompensas([{ ...LIVRO, nome: 'Dois livros' }]);
    expect((await dados.resgates()).map((r) => r.nome)).toEqual(['Um livro']);
  });

  it('o resgate não abre espaço no teto do dia', async () => {
    const { dados, relogio } = await montar();
    await dados.salvarConfigXp({ ...(await dados.configXp()), tetoDiario: 60 });
    await dados.salvarRecompensas([{ ...LIVRO, custo: 60 }]);
    await ganhar(dados, relogio, 3);
    await dados.resgatar('r-livro');
    await ganhar(dados, relogio, 1);
    expect(await dados.saldoXp()).toEqual({ hoje: 60, total: 0 });
  });

  it('backup leva a loja e os resgates', async () => {
    const { dados, relogio } = await montar();
    await dados.salvarRecompensas([LIVRO]);
    await ganhar(dados, relogio, 5);
    await dados.resgatar('r-livro');
    const copia = await dados.exportar();
    const outro = await montar();
    await outro.dados.restaurar(copia);
    expect(await outro.dados.recompensas()).toEqual([LIVRO]);
    expect((await outro.dados.resgates()).map((r) => [r.nome, r.custo])).toEqual([['Um livro', 100]]);
    expect(await outro.dados.resumoXp(HOJE, HOJE)).toEqual({ ganho: 100, saldo: 0, periodo: 100 });
  });
});

async function ganharSeis(dados: Dados, relogio: ReturnType<typeof relogioDeTeste>) {
  await ganhar(dados, relogio, 6); // 120 XP
}

describe('Progresso no banco', () => {
  it('o resgate é um lançamento negativo, sem tarefa, que o gatilho não deixa apagar', async () => {
    const { dados, relogio, db } = await noBanco();
    await dados.salvarRecompensas([LIVRO]);
    await ganhar(dados, relogio, 5);
    await dados.resgatar('r-livro');
    const linha = db.prepare(`select tarefa_id, pontos, motivo, descricao from xp_lancamentos where motivo = 'resgate'`).get();
    expect(linha).toEqual({ tarefa_id: null, pontos: -100, motivo: 'resgate', descricao: 'Um livro' });
    expect(() => db.prepare(`delete from xp_lancamentos where motivo = 'resgate'`).run()).toThrow(/só aceita inserção/);
  });

  it('backup do esquema 3 restaura sem a coluna nova', async () => {
    const antigo: ConteudoBackup = {
      app: 'my-board',
      esquema: 3,
      exportadoEm: '2026-12-01T00:00:00.000Z',
      tabelas: {
        tarefas: [],
        conclusoes: [],
        xp_lancamentos: [],
        semanas: [],
        ideias: [],
        configuracoes: [],
      },
    };
    expect(converterBackup(antigo, MIGRACOES.length).esquema).toBe(MIGRACOES.length);
    const { dados } = await noBanco();
    await dados.restaurar(antigo);
    expect(await dados.resgates()).toEqual([]);
  });
});
