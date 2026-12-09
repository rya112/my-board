import { beforeEach, describe, expect, it } from 'vitest';
import { migrar } from '../src/banco/migracoes.ts';
import { criarRepositorioTarefas } from '../src/banco/tarefas.ts';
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
  return { repo: criarRepositorioTarefas(banco, relogio, () => `id-${++n}`), db };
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
    expect(await repo.doDia('2026-12-31')).toEqual({ abertas: [], semPrazo: [], proximas: [] });
  });

  it('a tela Hoje sobre o banco: dia, feitas e erro ao mexer em tarefa que não está aberta', async () => {
    const { repo } = await novoRepo();
    const dados = dadosDoRepositorio(repo, () => dia);
    const a = await repo.criar({ titulo: 'A', prazo: dia });
    const b = await repo.criar({ titulo: 'B', prazo: dia });
    await dados.concluir(a.id);
    await dados.adiar(b.id);
    expect(await dados.hoje()).toEqual({ dia, abertas: [], feitas: [{ ...a }], semPrazo: [], proximas: [{ ...b, prazo: '2026-12-10' }] });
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
});
