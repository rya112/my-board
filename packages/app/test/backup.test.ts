import { abrirBackup, type ConteudoBackup, cifrarBackup, MIN_ITERACOES } from '@my-board/core';
import { describe, expect, it } from 'vitest';
import { exportarBanco, restaurarBanco } from '../src/banco/backup.ts';
import { criarRepositorioConfiguracoes } from '../src/banco/configuracoes.ts';
import { criarRepositorioIdeias } from '../src/banco/ideias.ts';
import { MIGRACOES, migrar } from '../src/banco/migracoes.ts';
import { repositorioSemanas } from '../src/banco/semanas.ts';
import { criarRepositorioTarefas } from '../src/banco/tarefas.ts';
import { saldoXp } from '../src/banco/xp.ts';
import { dadosDoRepositorio, dadosEmMemoria } from '../src/dados.ts';
import { bancoEmMemoria } from './apoio/sqlite-node.ts';

const DIA = '2026-12-09';
const SENHA = 'uma senha longa';
const rapido = { iteracoes: MIN_ITERACOES };

async function aparelho(prefixo: string) {
  const { banco, db } = bancoEmMemoria();
  await migrar(banco);
  let n = 0;
  let s = 0;
  const relogio = { agora: () => new Date(Date.UTC(2026, 11, 9, 12, 0, s++)), dia: () => DIA };
  const novoId = () => `${prefixo}-${++n}`;
  const dados = dadosDoRepositorio(
    {
      tarefas: criarRepositorioTarefas(banco, relogio, novoId),
      ideias: criarRepositorioIdeias(banco, relogio, novoId),
      configuracoes: criarRepositorioConfiguracoes(banco, relogio),
      backup: { exportar: () => exportarBanco(banco, relogio.agora()), restaurar: (c) => restaurarBanco(banco, c) },
      xp: { saldo: (dia: string) => saldoXp(banco, dia) },
      semanas: repositorioSemanas(banco),
    },
    () => DIA,
  );
  return { banco, db, dados };
}

/** Um app com um pouco de tudo: abertas, concluída, conclusão desfeita, removida, ideia, configurações. */
async function comDados() {
  const a = await aparelho('a');
  const { dados } = a;
  await dados.criar({ titulo: 'Pagar IPVA', prazo: DIA });
  await dados.criar({ titulo: 'Ler', prazo: null });
  await dados.criar({ titulo: 'Feita', prazo: DIA });
  await dados.criar({ titulo: 'Removida', prazo: DIA });
  const ids = (await dados.hoje()).abertas.map((t) => t.id);
  await dados.concluir(ids[1] ?? '');
  await dados.reabrir(ids[1] ?? '');
  await dados.concluir(ids[1] ?? '');
  await dados.remover(ids[2] ?? '');
  await dados.confirmar({ tipo: 'ideia', titulo: 'Vídeo sobre RAG', data: null, hora: null, esforco: 'M', recorrencia: null });
  await dados.salvarAvisos({ ligados: true, manha: '06:30', noite: null, ferias: null });
  await dados.configBackup();
  return a;
}

const semInstante = (c: ConteudoBackup) => ({ ...c, exportadoEm: '' });

describe('backup do banco', () => {
  it('ida e volta: exporta, cifra, abre e restaura num aparelho novo, igual ao original', async () => {
    const origem = await comDados();
    const exportado = await origem.dados.exportar();
    expect(exportado.esquema).toBe(MIGRACOES.length);
    expect(exportado.tabelas.conclusoes).toHaveLength(3);
    const arquivo = await cifrarBackup(exportado, SENHA, rapido);

    const destino = await aparelho('b');
    await destino.dados.criar({ titulo: 'Vai sumir', prazo: DIA });
    await destino.dados.restaurar(await abrirBackup(arquivo, SENHA));

    expect(semInstante(await destino.dados.exportar())).toEqual(semInstante(exportado));
    expect((await destino.dados.hoje()).abertas.map((t) => t.titulo)).toEqual(['Pagar IPVA']);
    expect((await destino.dados.hoje()).feitas.map((t) => t.titulo)).toEqual(['Feita']);
    expect((await destino.dados.ideias()).map((i) => i.texto)).toEqual(['Vídeo sobre RAG']);
    expect((await destino.dados.avisos()).manha).toBe('06:30');
  });

  it('depois de restaurar, o livro de conclusões continua só de inserção', async () => {
    const origem = await comDados();
    const destino = await aparelho('b');
    await destino.dados.restaurar(await origem.dados.exportar());
    expect(() => destino.db.prepare('delete from conclusoes').run()).toThrow('só aceita inserção');
    expect(() => destino.db.prepare("update conclusoes set tipo = 'desfeita'").run()).toThrow('só aceita inserção');
  });

  it('backup com problema não muda nada do que está no app', async () => {
    const origem = await comDados();
    const bom = await origem.dados.exportar();
    const destino = await aparelho('b');
    await destino.dados.criar({ titulo: 'Continua aqui', prazo: DIA });
    const antes = await destino.dados.exportar();

    const tarefas = bom.tabelas.tarefas ?? [];
    const ruins: [string, ConteudoBackup][] = [
      ['coluna desconhecida', { ...bom, tabelas: { ...bom.tabelas, tarefas: [{ ...tarefas[0], hackeada: 1 }] } }],
      ['nome de coluna com SQL', { ...bom, tabelas: { ...bom.tabelas, ideias: [{ 'id") values (1); drop table tarefas; --': 'x' }] } }],
      ['tabela desconhecida', { ...bom, tabelas: { ...bom.tabelas, sqlite_master: [] } }],
      ['CHECK recusa', { ...bom, tabelas: { ...bom.tabelas, tarefas: [{ ...tarefas[0], estado: 'perdida' }] } }],
      ['conclusão de tarefa que não existe', { ...bom, tabelas: { ...bom.tabelas, tarefas: [] } }],
      ['banco mais novo', { ...bom, esquema: MIGRACOES.length + 1 }],
      ['banco mais antigo', { ...bom, esquema: 0 }],
    ];
    for (const [nome, conteudo] of ruins) {
      await expect(destino.dados.restaurar(conteudo), nome).rejects.toThrow();
      expect(semInstante(await destino.dados.exportar()), nome).toEqual(semInstante(antes));
    }
    // Os gatilhos voltaram mesmo depois das falhas (2 do livro de conclusões, 2 do livro do XP).
    expect(() => destino.db.prepare('delete from conclusoes').run()).not.toThrow();
    expect(destino.db.prepare("select count(*) as n from sqlite_master where type = 'trigger'").get()).toEqual({ n: 6 });
  });

  it('configuração do lembrete: marca o começo na primeira leitura e guarda o último backup', async () => {
    const { dados } = await aparelho('a');
    expect(await dados.configBackup()).toEqual({ lembrete: true, ultimo: null, desde: DIA });
    await dados.salvarConfigBackup({ lembrete: false, ultimo: DIA, desde: DIA });
    expect(await dados.configBackup()).toEqual({ lembrete: false, ultimo: DIA, desde: DIA });
  });
});

describe('backup em memória (navegador)', () => {
  it('ida e volta no mesmo formato, e o banco aceita o que a memória exporta', async () => {
    const memoria = dadosEmMemoria(() => DIA, [{ id: 'x', titulo: 'Exemplo', esforco: 'P', prazo: DIA }]);
    await memoria.criar({ titulo: 'Outra', prazo: null });
    await memoria.concluir('x');
    await memoria.confirmar({ tipo: 'ideia', titulo: 'Ideia', data: null, hora: null, esforco: 'M', recorrencia: null });
    const exportado = await memoria.exportar();
    const arquivo = await cifrarBackup(exportado, SENHA, rapido);

    const outra = dadosEmMemoria(() => DIA);
    await outra.restaurar(await abrirBackup(arquivo, SENHA));
    expect(await outra.hoje()).toEqual(await memoria.hoje());
    expect(await outra.ideias()).toEqual(await memoria.ideias());

    const { dados } = await aparelho('b');
    await dados.restaurar(exportado);
    expect((await dados.hoje()).feitas.map((t) => t.titulo)).toEqual(['Exemplo']);
  });
});
