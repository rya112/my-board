import { readFileSync } from 'node:fs';
import type { ConteudoBackup, ModuloSubprojeto, TarefaSugerida } from '@my-board/core';
import { importarArquivo, MODULO_FINANCE, TABELAS_FINANCE } from '@my-board/finance';
import { describe, expect, it } from 'vitest';
import { exportarComSubprojetos, restaurarComSubprojetos } from '../src/banco/backup.ts';
import type { Banco } from '../src/banco/banco.ts';
import { criarRepositorioConfiguracoes } from '../src/banco/configuracoes.ts';
import { criarRepositorioIdeias } from '../src/banco/ideias.ts';
import { migrar } from '../src/banco/migracoes.ts';
import { repositorioSemanas } from '../src/banco/semanas.ts';
import { criarRepositorioTarefas } from '../src/banco/tarefas.ts';
import { repositorioXp } from '../src/banco/xp.ts';
import { dadosDoRepositorio } from '../src/dados.ts';
import { CHAVE_SUBPROJETOS, criarSubprojetos } from '../src/subprojetos.ts';
import { bancoEmMemoria } from './apoio/sqlite-node.ts';

const DIA = '2026-12-11';

/** Um subprojeto de mentira, com uma tabela de metas e regras simples. */
function moduloDeTeste(
  id: 'finance' | 'trip',
  opcoes: { sugestoes?: TarefaSugerida[]; falhar?: boolean; intervalo?: number } = {},
): ModuloSubprojeto {
  return {
    descricao: { id, nome: id === 'finance' ? 'Finanças' : 'Viagens', resumo: 'De teste.' },
    migracoes: [
      `create table metas (id text primary key not null, nome text not null, valor integer not null check (valor >= 0));
       create table lancamentos (id text primary key not null, meta_id text not null references metas (id));`,
    ],
    tabelasBackup: ['metas', 'lancamentos'],
    criar: (banco) => ({
      async cards() {
        if (opcoes.falhar) throw new Error('quebrou');
        const metas = await banco.consultar<{ nome: string; valor: number }>('select nome, valor from metas order by rowid');
        return [{ id: 'metas', titulo: 'Metas do mês', linhas: metas.map((m) => `${m.nome}: ${m.valor}`), rota: `#${id}` }];
      },
      tarefasSugeridas: async () => opcoes.sugestoes ?? [],
      tarefasEmSegundoPlano: opcoes.intervalo ? [{ id: 'vigia', descricao: 'Vigia', intervaloMinutos: opcoes.intervalo }] : [],
      saude: async () => ({ estado: 'ok', mensagem: 'Tudo certo.' }),
    }),
  };
}

async function montar(modulos: readonly ModuloSubprojeto[]) {
  const { banco } = bancoEmMemoria();
  await migrar(banco);
  let n = 0;
  let s = 0;
  const relogio = { agora: () => new Date(Date.UTC(2026, 11, 11, 12, 0, s++)), dia: () => DIA };
  const configuracoes = criarRepositorioConfiguracoes(banco, relogio);
  const bancos = new Map<string, Banco>();
  const subprojetos = criarSubprojetos({
    modulos,
    configuracoes,
    abrirBanco: async (id, migracoes) => {
      const b = bancoEmMemoria().banco;
      await migrar(b, migracoes);
      bancos.set(id, b);
      return b;
    },
    confirmar: (p, origem) => dados.confirmar(p, origem),
  });
  const dados = dadosDoRepositorio(
    {
      tarefas: criarRepositorioTarefas(banco, relogio, () => `t-${++n}`),
      ideias: criarRepositorioIdeias(banco, relogio),
      configuracoes,
      backup: {
        exportar: async () => exportarComSubprojetos(banco, relogio.agora(), await subprojetos.paraExportar()),
        restaurar: async (c) => restaurarComSubprojetos(banco, c, await subprojetos.paraRestaurar(Object.keys(c.subprojetos ?? {}))),
      },
      xp: repositorioXp(banco, relogio),
      semanas: repositorioSemanas(banco),
    },
    () => DIA,
  );
  return { banco, bancos, subprojetos, dados };
}

const sugestao = (id: string, titulo: string): TarefaSugerida => ({ id, titulo, esforco: 'P', prazo: DIA });

describe('subprojetos', () => {
  it('sem nenhum disponível, a tela Hoje não muda', async () => {
    const { subprojetos } = await montar([]);
    expect(subprojetos.disponiveis).toEqual([]);
    expect(await subprojetos.doHoje(DIA)).toEqual({ cards: [], sugestoes: [], falhas: [] });
    expect(await subprojetos.paraExportar()).toEqual(new Map());
  });

  it('começa desligado e não abre o banco do subprojeto', async () => {
    const { subprojetos, bancos } = await montar([moduloDeTeste('finance')]);
    expect(await subprojetos.estados()).toEqual([{ descricao: expect.objectContaining({ id: 'finance' }), ligado: false, saude: null }]);
    expect((await subprojetos.doHoje(DIA)).cards).toEqual([]);
    expect(bancos.size).toBe(0);
  });

  it('ligado, mostra os cards e a saúde; desligado de novo, some', async () => {
    const { subprojetos } = await montar([moduloDeTeste('finance')]);
    await subprojetos.ligar('finance', true);
    const { cards } = await subprojetos.doHoje(DIA);
    expect(cards.map((c) => c.card.titulo)).toEqual(['Metas do mês']);
    expect((await subprojetos.estados())[0]?.saude).toEqual({ estado: 'ok', mensagem: 'Tudo certo.' });

    await subprojetos.ligar('finance', false);
    expect((await subprojetos.doHoje(DIA)).cards).toEqual([]);
  });

  it('um subprojeto que falha não derruba os outros', async () => {
    const { subprojetos } = await montar([moduloDeTeste('finance', { falhar: true }), moduloDeTeste('trip')]);
    await subprojetos.ligar('finance', true);
    await subprojetos.ligar('trip', true);
    const r = await subprojetos.doHoje(DIA);
    expect(r.falhas.map((f) => f.id)).toEqual(['finance']);
    expect(r.cards.map((c) => c.subprojeto.id)).toEqual(['trip']);
  });

  it('tarefa em segundo plano com intervalo curto demais é recusada', async () => {
    const { subprojetos } = await montar([moduloDeTeste('trip', { intervalo: 5 })]);
    await subprojetos.ligar('trip', true);
    expect((await subprojetos.doHoje(DIA)).falhas.map((f) => f.id)).toEqual(['trip']);
    expect((await subprojetos.estados())[0]?.saude?.estado).toBe('erro');
  });

  it('recusa módulo inválido ou repetido', async () => {
    await expect(montar([moduloDeTeste('finance'), moduloDeTeste('finance')])).rejects.toThrow('Subprojeto repetido');
    await expect(montar([{ ...moduloDeTeste('finance'), tabelasBackup: ['x; drop'] }])).rejects.toThrow('inválido');
    const { subprojetos } = await montar([]);
    await expect(subprojetos.ligar('finance', true)).rejects.toThrow('desconhecido');
  });

  it('sugestão só vira tarefa ao aceitar, com a origem do subprojeto, e não volta', async () => {
    const sugestoes = [sugestao('revisar:2026-12-11', 'Revisar 12 lançamentos'), sugestao('fechar-mes:2026-12', 'Fechar o mês')];
    const { subprojetos, dados, banco } = await montar([moduloDeTeste('finance', { sugestoes })]);
    await subprojetos.ligar('finance', true);

    const antes = await subprojetos.doHoje(DIA);
    expect(antes.sugestoes.map((s) => s.id)).toEqual(['finance:revisar:2026-12-11', 'finance:fechar-mes:2026-12']);
    expect((await dados.hoje()).abertas).toEqual([]);

    const [revisar, fechar] = antes.sugestoes;
    if (!revisar || !fechar) throw new Error('faltam sugestões');
    // Dois toques seguidos: uma tarefa só.
    await Promise.all([subprojetos.aceitar(revisar), subprojetos.aceitar(revisar)]);
    await subprojetos.dispensar(fechar);

    const abertas = (await dados.hoje()).abertas;
    expect(abertas.map((t) => [t.titulo, t.esforco, t.prazo])).toEqual([['Revisar 12 lançamentos', 'P', DIA]]);
    expect(await banco.consultar('select origem from tarefas')).toEqual([{ origem: 'finance' }]);
    expect((await subprojetos.doHoje(DIA)).sugestoes).toEqual([]);
  });
});

describe('backup com subprojetos', () => {
  async function comFinancas() {
    const a = await montar([moduloDeTeste('finance'), moduloDeTeste('trip')]);
    await a.dados.criar({ titulo: 'Pagar a luz', prazo: DIA });
    await a.subprojetos.ligar('finance', true);
    await a.subprojetos.doHoje(DIA);
    const fin = a.bancos.get('finance');
    if (!fin) throw new Error('sem banco');
    await fin.executar(`insert into metas values ('m1', 'Reserva', 1000)`);
    await fin.executar(`insert into lancamentos values ('l1', 'm1')`);
    return { ...a, fin };
  }

  it('leva um bloco só dos subprojetos ligados', async () => {
    const { dados } = await comFinancas();
    const c = await dados.exportar();
    expect(Object.keys(c.subprojetos ?? {})).toEqual(['finance']);
    expect(c.subprojetos?.finance).toEqual({
      esquema: 1,
      tabelas: { metas: [{ id: 'm1', nome: 'Reserva', valor: 1000 }], lancamentos: [{ id: 'l1', meta_id: 'm1' }] },
    });
    const config = c.tabelas.configuracoes?.find((l) => l.chave === CHAVE_SUBPROJETOS);
    expect(JSON.parse(String(config?.valor)).ligados).toEqual(['finance']);
  });

  it('sem subprojeto ligado, o backup fica como antes', async () => {
    const { dados } = await montar([moduloDeTeste('finance')]);
    expect('subprojetos' in (await dados.exportar())).toBe(false);
  });

  it('restaura o principal e cada subprojeto no seu banco', async () => {
    const origem = await comFinancas();
    const backup = await origem.dados.exportar();

    const destino = await montar([moduloDeTeste('finance'), moduloDeTeste('trip')]);
    await destino.dados.restaurar(backup);
    expect((await destino.dados.hoje()).abertas.map((t) => t.titulo)).toEqual(['Pagar a luz']);
    expect((await destino.subprojetos.config()).ligados).toEqual(['finance']);
    const { cards } = await destino.subprojetos.doHoje(DIA);
    expect(cards[0]?.card.linhas).toEqual(['Reserva: 1000']);
  });

  it('um bloco recusado desfaz tudo, inclusive o principal', async () => {
    const origem = await comFinancas();
    const backup = await origem.dados.exportar();
    const quebrado: ConteudoBackup = {
      ...backup,
      subprojetos: { finance: { esquema: 1, tabelas: { metas: [{ id: 'm1', nome: 'Reserva', valor: -5 }], lancamentos: [] } } },
    };

    const destino = await comFinancas();
    await destino.dados.criar({ titulo: 'Só no destino', prazo: DIA });
    await expect(destino.dados.restaurar(quebrado)).rejects.toThrow();
    expect((await destino.dados.hoje()).abertas.map((t) => t.titulo).sort()).toEqual(['Pagar a luz', 'Só no destino']);
    expect(await destino.fin.consultar('select id, valor from metas')).toEqual([{ id: 'm1', valor: 1000 }]);
  });

  it('o principal recusado não mexe nos subprojetos', async () => {
    const origem = await comFinancas();
    const backup = await origem.dados.exportar();
    const quebrado: ConteudoBackup = {
      ...backup,
      tabelas: { ...backup.tabelas, tarefas: [{ id: 'x', titulo: '' }] },
      subprojetos: { finance: { esquema: 1, tabelas: { metas: [], lancamentos: [] } } },
    };
    const destino = await comFinancas();
    await expect(destino.dados.restaurar(quebrado)).rejects.toThrow();
    expect(await destino.fin.consultar('select id from metas')).toEqual([{ id: 'm1' }]);
  });

  it('recusa bloco de subprojeto que este app não tem, sem mudar nada', async () => {
    const origem = await comFinancas();
    const backup = await origem.dados.exportar();
    const destino = await montar([moduloDeTeste('trip')]);
    await destino.dados.criar({ titulo: 'Fica', prazo: DIA });
    await expect(destino.dados.restaurar(backup)).rejects.toThrow('subprojeto que este app não tem (finance)');
    expect((await destino.dados.hoje()).abertas.map((t) => t.titulo)).toEqual(['Fica']);
  });

  it('subprojeto ligado sem bloco no backup fica como está', async () => {
    const destino = await comFinancas();
    const semNada = await montar([moduloDeTeste('finance')]);
    await destino.dados.restaurar(await semNada.dados.exportar());
    expect(await destino.fin.consultar('select id from metas')).toEqual([{ id: 'm1' }]);
    expect((await destino.subprojetos.config()).ligados).toEqual([]);
  });

  it('bloco de uma versão mais nova do banco do subprojeto é recusado', async () => {
    const origem = await comFinancas();
    const backup = await origem.dados.exportar();
    const futuro: ConteudoBackup = { ...backup, subprojetos: { finance: { esquema: 9, tabelas: {} } } };
    const destino = await comFinancas();
    await expect(destino.dados.restaurar(futuro)).rejects.toThrow('versão mais nova');
  });
});

describe('backup com o finance de verdade', () => {
  async function comFinance() {
    const a = await montar([MODULO_FINANCE]);
    await a.subprojetos.ligar('finance', true);
    const fin = (await a.subprojetos.banco('finance')) as Banco;
    await importarArquivo(
      fin,
      'conta.ofx',
      new Uint8Array(readFileSync(new URL('../../finance/test/fixtures/banco-exemplo-corrente.ofx', import.meta.url))),
    );
    // Um lançamento que aponta para um que vem depois dele na tabela (como um estorno importado antes da compra).
    await fin.executar(
      'update lancamentos set estorno_de = (select max(id) from lancamentos) where id = (select min(id) from lancamentos)',
    );
    return { ...a, fin };
  }

  it('volta igual, mesmo com referência para uma linha que vem depois', async () => {
    const origem = await comFinance();
    const backup = await origem.dados.exportar();
    expect(Object.keys(backup.subprojetos?.finance?.tabelas ?? {})).toEqual([...TABELAS_FINANCE]);

    const destino = await montar([MODULO_FINANCE]);
    await destino.dados.restaurar(backup);
    const fin = await destino.subprojetos.banco('finance');
    const [n] = await fin.consultar<{ n: number }>('select count(*) as n from lancamentos where estorno_de is not null');
    expect(n?.n).toBe(1);
    expect((await destino.subprojetos.doHoje(DIA)).cards.map((c) => c.card.id)).toEqual(['revisar', 'mes']);
  });

  it('uma referência quebrada ainda recusa o backup inteiro', async () => {
    const origem = await comFinance();
    const backup = await origem.dados.exportar();
    const bloco = backup.subprojetos?.finance;
    if (!bloco) throw new Error('sem bloco');
    const lancamentos = (bloco.tabelas.lancamentos ?? []).map((l, i) => (i === 0 ? { ...l, estorno_de: 9999 } : l));
    const quebrado: ConteudoBackup = { ...backup, subprojetos: { finance: { ...bloco, tabelas: { ...bloco.tabelas, lancamentos } } } };

    const destino = await montar([MODULO_FINANCE]);
    await destino.dados.criar({ titulo: 'Fica', prazo: DIA });
    await expect(destino.dados.restaurar(quebrado)).rejects.toThrow(/FOREIGN KEY/i);
    expect((await destino.dados.hoje()).abertas.map((t) => t.titulo)).toEqual(['Fica']);
  });
});
