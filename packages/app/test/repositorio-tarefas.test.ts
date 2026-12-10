import type { ConteudoBackup } from '@my-board/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportarBanco, restaurarBanco } from '../src/banco/backup.ts';
import { criarRepositorioConfiguracoes } from '../src/banco/configuracoes.ts';
import { criarRepositorioIdeias } from '../src/banco/ideias.ts';
import { migrar } from '../src/banco/migracoes.ts';
import { repositorioSemanas } from '../src/banco/semanas.ts';
import { criarRepositorioTarefas } from '../src/banco/tarefas.ts';
import { saldoXp } from '../src/banco/xp.ts';
import { dadosDoRepositorio } from '../src/dados.ts';
import { bancoEmMemoria } from './apoio/sqlite-node.ts';

let dia = '2026-12-09';
let segundos = 0;
const relogio = {
  // Cada chamada avança 1 s, para a ordem por instante ser previsível.
  agora: () => new Date(Date.UTC(2026, 11, 9, 12, 0, segundos++)),
  dia: () => dia,
};

async function novoRepo() {
  const { banco, db } = bancoEmMemoria();
  await migrar(banco);
  let n = 0;
  return {
    repo: criarRepositorioTarefas(banco, relogio, () => `id-${++n}`),
    ideias: criarRepositorioIdeias(banco, relogio, () => `ideia-${++n}`),
    configuracoes: criarRepositorioConfiguracoes(banco, relogio),
    backup: { exportar: () => exportarBanco(banco, relogio.agora()), restaurar: (c: ConteudoBackup) => restaurarBanco(banco, c) },
    xp: { saldo: (dia: string) => saldoXp(banco, dia) },
    semanas: repositorioSemanas(banco),
    db,
  };
}

beforeEach(() => {
  dia = '2026-12-09';
  segundos = 0;
});

describe('repositório de tarefas', () => {
  it('cria com título limpo e valida título e prazo', async () => {
    const { repo } = await novoRepo();
    expect(await repo.criar({ titulo: '  Pagar luz  ', prazo: '2026-12-09' })).toEqual({
      id: 'id-1',
      titulo: 'Pagar luz',
      esforco: 'M',
      prazo: '2026-12-09',
    });
    await expect(repo.criar({ titulo: '   ' })).rejects.toThrow('vazio');
    await expect(repo.criar({ titulo: 'x', prazo: '2026-02-30' })).rejects.toThrow('Data inválida');
  });

  it('o dia traz abertas até hoje (atrasadas primeiro), as sem prazo e as próximas', async () => {
    const { repo } = await novoRepo();
    await repo.criar({ titulo: 'Hoje', prazo: '2026-12-09' });
    await repo.criar({ titulo: 'Ontem', prazo: '2026-12-08' });
    await repo.criar({ titulo: 'Amanhã', prazo: '2026-12-10' });
    await repo.criar({ titulo: 'Livre' });
    const doDia = await repo.doDia('2026-12-09');
    expect(doDia.abertas.map((t) => t.titulo)).toEqual(['Ontem', 'Hoje']);
    expect(doDia.semPrazo.map((t) => t.titulo)).toEqual(['Livre']);
    expect(doDia.proximas.map((t) => t.titulo)).toEqual(['Amanhã']);
  });

  it('concluir registra no livro com o dia do aparelho; concluir de novo devolve null', async () => {
    const { repo, db } = await novoRepo();
    const t = await repo.criar({ titulo: 'A', prazo: '2026-12-08' });
    expect(await repo.concluir(t.id)).toMatchObject({ id: t.id });
    expect(await repo.concluir(t.id)).toBeNull();
    expect(await repo.concluir('nao-existe')).toBeNull();
    expect(db.prepare('select tarefa_id, data_ocorrencia, dia, tipo from conclusoes').all()).toEqual([
      { tarefa_id: t.id, data_ocorrencia: '2026-12-08', dia: '2026-12-09', tipo: 'concluida' },
    ]);
    expect((await repo.feitasNoDia('2026-12-09')).map((x) => x.id)).toEqual([t.id]);
    expect(await repo.feitasNoDia('2026-12-10')).toEqual([]);
    expect((await repo.doDia('2026-12-09')).abertas).toEqual([]);
  });

  it('feitas do dia saem na ordem em que foram concluídas', async () => {
    const { repo } = await novoRepo();
    const a = await repo.criar({ titulo: 'A', prazo: dia });
    const b = await repo.criar({ titulo: 'B', prazo: dia });
    await repo.concluir(b.id);
    await repo.concluir(a.id);
    expect((await repo.feitasNoDia(dia)).map((x) => x.titulo)).toEqual(['B', 'A']);
  });

  it('adiar, editar e remover só mexem em tarefa aberta', async () => {
    const { repo } = await novoRepo();
    const t = await repo.criar({ titulo: 'A', prazo: '2026-12-09' });
    expect(await repo.adiar(t.id, '2026-12-12')).toMatchObject({ prazo: '2026-12-12' });
    await expect(repo.adiar(t.id, 'amanhã')).rejects.toThrow('Data inválida');
    expect(await repo.editar(t.id, { titulo: ' B ', prazo: null })).toMatchObject({ titulo: 'B', prazo: null });
    expect(await repo.editar(t.id, {})).toBeNull();
    expect(await repo.remover(t.id)).toMatchObject({ id: t.id });
    expect(await repo.remover(t.id)).toBeNull();
    expect(await repo.adiar(t.id, '2026-12-20')).toBeNull();
    expect(await repo.doDia('2026-12-31')).toEqual({ abertas: [], semPrazo: [], proximas: [], recorrentes: [] });
  });

  it('a tela Hoje sobre o banco: dia, feitas e erro ao mexer em tarefa que não está aberta', async () => {
    const { repo, ideias, configuracoes, backup, xp, semanas } = await novoRepo();
    const dados = dadosDoRepositorio({ tarefas: repo, ideias, configuracoes, backup, xp, semanas }, () => dia);
    const a = await repo.criar({ titulo: 'A', prazo: dia });
    const b = await repo.criar({ titulo: 'B', prazo: dia });
    await dados.concluir(a.id);
    await dados.adiar(b.id);
    expect(await dados.hoje()).toEqual({
      dia,
      abertas: [],
      feitas: [{ ...a }],
      semPrazo: [],
      proximas: [{ ...b, prazo: '2026-12-10' }],
      recorrentes: [],
    });
    await expect(dados.concluir(a.id)).rejects.toThrow('fora do estado esperado');
    dia = '2026-12-10';
    expect((await dados.hoje()).abertas.map((t) => t.id)).toEqual([b.id]);
  });

  it('reabrir desfaz conclusão (com evento no livro) e remoção; tarefa aberta devolve null', async () => {
    const { repo, db } = await novoRepo();
    const a = await repo.criar({ titulo: 'A', prazo: dia });
    const b = await repo.criar({ titulo: 'B', prazo: dia });
    expect(await repo.reabrir(a.id)).toBeNull();
    await repo.concluir(a.id);
    expect(await repo.reabrir(a.id)).toMatchObject({ id: a.id });
    expect(await repo.feitasNoDia(dia)).toEqual([]);
    expect(db.prepare('select tipo from conclusoes order by registrada_em').all()).toEqual([{ tipo: 'concluida' }, { tipo: 'desfeita' }]);
    await repo.remover(b.id);
    expect(await repo.reabrir(b.id)).toMatchObject({ id: b.id });
    expect((await repo.doDia(dia)).abertas.map((t) => t.id)).toEqual([a.id, b.id]);
    expect(await repo.reabrir('nao-existe')).toBeNull();
    // Concluir de novo depois de desfazer volta para as feitas.
    await repo.concluir(a.id);
    expect((await repo.feitasNoDia(dia)).map((t) => t.id)).toEqual([a.id]);
  });

  it('confirmar proposta: tarefa (hora no título, origem captura) ou ideia', async () => {
    const { repo, ideias, configuracoes, backup, xp, semanas, db } = await novoRepo();
    const dados = dadosDoRepositorio({ tarefas: repo, ideias, configuracoes, backup, xp, semanas }, () => dia);
    await dados.confirmar({ tipo: 'tarefa', titulo: 'Dentista', data: '2026-12-15', hora: '09:00', esforco: 'M', recorrencia: null });
    await dados.confirmar({ tipo: 'ideia', titulo: 'Vídeo sobre RAG', data: null, hora: null, esforco: 'M', recorrencia: null });
    expect(db.prepare('select titulo, prazo, origem from tarefas').all()).toEqual([
      { titulo: 'Dentista às 09:00', prazo: '2026-12-15', origem: 'captura' },
    ]);
    expect((await dados.ideias()).map((i) => i.texto)).toEqual(['Vídeo sobre RAG']);
  });
});

describe('repositório de ideias', () => {
  it('cria (texto limpo), lista as mais recentes primeiro e remove de vez', async () => {
    const { ideias } = await novoRepo();
    const a = await ideias.criar('  podcast   de finanças ');
    const b = await ideias.criar('app de receitas', 'captura');
    expect(a.texto).toBe('podcast de finanças');
    expect((await ideias.listar()).map((i) => i.id)).toEqual([b.id, a.id]);
    expect(await ideias.remover(a.id)).toBe(true);
    expect(await ideias.remover(a.id)).toBe(false);
    expect((await ideias.listar()).map((i) => i.id)).toEqual([b.id]);
    await expect(ideias.criar('   ')).rejects.toThrow('vazia');
  });
});

describe('configurações', () => {
  it('avisos: padrão sem nada gravado, grava, sobrescreve e recusa inválida', async () => {
    const { repo, ideias, configuracoes, backup, xp, semanas, db } = await novoRepo();
    const dados = dadosDoRepositorio({ tarefas: repo, ideias, configuracoes, backup, xp, semanas }, () => dia);
    expect(await dados.avisos()).toEqual({ ligados: false, manha: '07:00', noite: '21:30', ferias: null });
    await dados.salvarAvisos({ ligados: true, manha: '06:30', noite: null, ferias: null });
    await dados.salvarAvisos({ ligados: true, manha: '06:45', noite: null, ferias: { de: '2026-12-20', ate: '2026-12-31' } });
    expect(await dados.avisos()).toEqual({ ligados: true, manha: '06:45', noite: null, ferias: { de: '2026-12-20', ate: '2026-12-31' } });
    expect(db.prepare('select count(*) as n from configuracoes').get()).toEqual({ n: 1 });
    await expect(dados.salvarAvisos({ ligados: true, manha: '7h', noite: null, ferias: null })).rejects.toThrow('manhã');
    expect((await dados.avisos()).manha).toBe('06:45');
  });

  it('ler e gravar qualquer JSON; o banco recusa valor que não é JSON', async () => {
    const { configuracoes, db } = await novoRepo();
    expect(await configuracoes.ler('x')).toBeUndefined();
    await configuracoes.gravar('x', { a: 1 });
    expect(await configuracoes.ler('x')).toEqual({ a: 1 });
    expect(() => db.prepare("update configuracoes set valor = 'nao json' where chave = 'x'").run()).toThrow();
  });
});
