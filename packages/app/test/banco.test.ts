import { describe, expect, it } from 'vitest';
import { BancoMaisNovo, MIGRACOES, migrar } from '../src/banco/migracoes.ts';
import { bancoEmMemoria } from './apoio/sqlite-node.ts';

const versao = async (banco: ReturnType<typeof bancoEmMemoria>['banco']) =>
  Number((await banco.consultar<{ user_version: number }>('pragma user_version'))[0]?.user_version);

describe('transações', () => {
  it('erro desfaz tudo e é relançado', async () => {
    const { banco } = bancoEmMemoria();
    await banco.script('create table t (x integer)');
    await expect(
      banco.transacao(async (tx) => {
        await tx.executar('insert into t values (1)');
        throw new Error('falhou');
      }),
    ).rejects.toThrow('falhou');
    expect(await banco.consultar('select * from t')).toEqual([]);
  });

  it('uma consulta não cai no meio de uma transação em andamento', async () => {
    const { banco } = bancoEmMemoria();
    await banco.script('create table t (x integer)');
    let liberar = () => {};
    const pausa = new Promise<void>((r) => {
      liberar = r;
    });
    const tx = banco.transacao(async (t) => {
      await t.executar('insert into t values (1)');
      await pausa;
      throw new Error('desfaz');
    });
    // Chamada feita durante a transação: só roda depois do rollback.
    const consulta = banco.consultar<{ n: number }>('select count(*) as n from t');
    liberar();
    await expect(tx).rejects.toThrow('desfaz');
    expect((await consulta)[0]?.n).toBe(0);
  });
});

describe('migrações', () => {
  it('banco novo vai para a última versão, e rodar de novo não faz nada', async () => {
    const { banco } = bancoEmMemoria();
    expect(await migrar(banco)).toEqual({ de: 0, para: MIGRACOES.length });
    expect(await migrar(banco)).toEqual({ de: MIGRACOES.length, para: MIGRACOES.length });
    const tabelas = await banco.consultar<{ name: string }>("select name from sqlite_master where type = 'table' order by name");
    expect(tabelas.map((t) => t.name)).toEqual(['conclusoes', 'configuracoes', 'ideias', 'semanas', 'tarefas', 'xp_lancamentos']);
  });

  it('atualiza de uma versão para a seguinte sem perder dados', async () => {
    const { banco } = bancoEmMemoria();
    const v1 = 'create table notas (id integer primary key, texto text not null);';
    const v2 = "alter table notas add column cor text not null default 'cinza';";
    await migrar(banco, [v1]);
    await banco.executar("insert into notas (texto) values ('antes da v2')");
    expect(await migrar(banco, [v1, v2])).toEqual({ de: 1, para: 2 });
    expect(await banco.consultar('select texto, cor from notas')).toEqual([{ texto: 'antes da v2', cor: 'cinza' }]);
  });

  it('migração com erro não entra pela metade e a versão não muda', async () => {
    const { banco } = bancoEmMemoria();
    await migrar(banco, ['create table a (x integer);']);
    await expect(migrar(banco, ['create table a (x integer);', 'create table b (x integer); isto não é sql;'])).rejects.toThrow();
    expect(await versao(banco)).toBe(1);
    expect(await banco.consultar("select name from sqlite_master where name = 'b'")).toEqual([]);
  });

  it('banco de um app mais novo não é tocado', async () => {
    const { banco } = bancoEmMemoria();
    await banco.script('pragma user_version = 99');
    await expect(migrar(banco)).rejects.toBeInstanceOf(BancoMaisNovo);
    expect(await versao(banco)).toBe(99);
  });

  it('o livro de conclusões só aceita inserção', async () => {
    const { banco } = bancoEmMemoria();
    await migrar(banco);
    const agora = '2026-12-09T12:00:00.000Z';
    await banco.executar("insert into tarefas (id, titulo, criada_em, atualizada_em, estado) values ('t1', 'Tarefa', ?, ?, 'concluida')", [
      agora,
      agora,
    ]);
    await banco.executar("insert into conclusoes (id, tarefa_id, dia, registrada_em) values ('c1', 't1', '2026-12-09', ?)", [agora]);
    await expect(banco.executar("update conclusoes set dia = '2026-12-10'")).rejects.toThrow('só aceita inserção');
    await expect(banco.executar('delete from conclusoes')).rejects.toThrow('só aceita inserção');
    await expect(banco.executar("delete from tarefas where id = 't1'")).rejects.toThrow(/FOREIGN KEY/i);
  });

  it('as regras de formato valem no próprio banco', async () => {
    const { banco } = bancoEmMemoria();
    await migrar(banco);
    const inserir = (titulo: string, prazo: string | null, esforco = 'M') =>
      banco.executar('insert into tarefas (id, titulo, prazo, esforco, criada_em, atualizada_em) values (?, ?, ?, ?, ?, ?)', [
        crypto.randomUUID(),
        titulo,
        prazo,
        esforco,
        'x',
        'x',
      ]);
    await expect(inserir('   ', null)).rejects.toThrow(/CHECK/i);
    await expect(inserir('ok', '09/12/2026')).rejects.toThrow(/CHECK/i);
    await expect(inserir('ok', null, 'XG')).rejects.toThrow(/CHECK/i);
    await expect(banco.executar("insert into configuracoes values ('a', 'não é json', 'x')")).rejects.toThrow(/CHECK/i);
  });
});
