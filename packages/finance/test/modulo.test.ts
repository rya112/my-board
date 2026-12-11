import { type BancoDoSubprojeto, problemasDoModulo } from '@my-board/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { importarArquivo } from '../src/importacao.ts';
import { criarMeta } from '../src/metas.ts';
import { criarFinance, MODULO_FINANCE, TABELAS_FINANCE } from '../src/modulo.ts';
import { amostra, bancoDeTeste } from './apoio/banco.ts';

describe('módulo do finance', () => {
  it('passa na conferência do app, e o backup leva todas as tabelas do banco', () => {
    const { banco, db } = bancoDeTeste();
    expect(problemasDoModulo(MODULO_FINANCE, criarFinance(banco).tarefasEmSegundoPlano)).toEqual([]);
    const tabelas = db
      .prepare(`select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name`)
      .all()
      .map((t) => String(t.name));
    expect([...TABELAS_FINANCE].sort()).toEqual(tabelas);
  });
});

describe('o finance na tela Hoje', () => {
  let banco: BancoDoSubprojeto;
  const HOJE = '2026-11-05';

  beforeEach(() => {
    banco = bancoDeTeste().banco;
  });

  it('sem nada importado: nenhum card, saúde pede atenção, e só sugere fechar o mês depois do dia 3', async () => {
    const f = criarFinance(banco);
    expect(await f.cards(HOJE)).toEqual([]);
    expect(await f.saude()).toEqual({ estado: 'atencao', mensagem: 'Nenhum extrato importado ainda.' });
    expect(await f.tarefasSugeridas('2026-11-02')).toEqual([]);
    expect(await f.tarefasSugeridas(HOJE)).toEqual([
      { id: 'fechar-mes:2026-10', titulo: 'Fechar outubro: importar os extratos e revisar', esforco: 'M', prazo: '2026-11-10' },
    ]);
    // Vista depois do dia 10: sem prazo, para não nascer atrasada.
    expect((await f.tarefasSugeridas('2026-11-11'))[0]?.prazo).toBeNull();
  });

  it('com extrato: card de revisão, do mês e das metas; sugestão de revisar ligada à importação', async () => {
    await importarArquivo(banco, 'conta.ofx', amostra('banco-exemplo-corrente.ofx'));
    await criarMeta(banco, { nome: 'Viagem', alvo: '10000', prazo: '2027-12', guardado: '3000' }, HOJE);
    const f = criarFinance(banco);

    const cards = await f.cards(HOJE);
    expect(cards.map((c) => [c.id, c.titulo, c.rota])).toEqual([
      ['revisar', 'Para revisar', '#financas/revisar'],
      ['mes', 'Finanças de outubro', '#financas'],
      ['metas', 'Metas', '#financas'],
    ]);
    expect(cards[0]?.linhas[0]).toMatch(/^7 lançamentos esperando categoria, \d com sugestão\.$/);
    expect(cards[1]?.linhas).toHaveLength(3);
    expect(cards[2]?.linhas.map((l) => l.replace(/\s/g, ' '))).toEqual(['Viagem: 30% · R$ 500,00 por mês']);

    const [revisar] = await f.tarefasSugeridas('2026-11-02');
    expect(revisar).toMatchObject({ id: 'revisar:1', titulo: 'Revisar 7 lançamentos', esforco: 'P', prazo: null });
    expect((await f.saude()).estado).toBe('ok');
  });
});
