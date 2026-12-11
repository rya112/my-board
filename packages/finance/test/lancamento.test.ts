import type { BancoDoSubprojeto } from '@my-board/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { aprovarSugestoes, definirCategoria, listarCategorias, listarParaRevisar } from '../src/categorias.ts';
import { importarArquivo } from '../src/importacao.ts';
import { lerLancamento, reabrirRevisao } from '../src/lancamento.ts';
import { criarMeta, ligarLancamento } from '../src/metas.ts';
import { amostra, bancoDeTeste } from './apoio/banco.ts';
import { so } from './apoio/so.ts';

describe('um lançamento', () => {
  let banco: BancoDoSubprojeto;
  const idDe = async (descricao: string) =>
    Number(
      so(
        (await banco.consultar<{ id: number }>('select id from lancamentos where descricao = ? order by id limit 1', [descricao]))[0],
        descricao,
      ).id,
    );
  const categoria = async (nome: string) =>
    so(
      (await listarCategorias(banco)).find((c) => c.nome === nome),
      nome,
    ).id;
  const naRevisao = async () => (await listarParaRevisar(banco, { limite: 100 })).linhas.map((l) => l.id);

  beforeEach(async () => {
    banco = bancoDeTeste().banco;
    await importarArquivo(banco, 'fatura.csv', amostra('c6-fatura-exemplo.csv'));
  });

  it('traz todos os detalhes', async () => {
    const l = await lerLancamento(banco, await idDe('STREAMING EXEMPLO'));
    expect(l).toMatchObject({
      data: '2026-10-14',
      mes: '2026-11-01',
      valor: -4490,
      conta: 'Cartão C6',
      porFatura: true,
      finalCartao: '3333',
      categoriaDoBanco: 'TV por assinatura / Serviços de rádio',
      estrangeiro: { valor: -799, moeda: 'USD', cotacao: '5.62' },
      categoria: 'Assinaturas',
      origemCategoria: 'banco',
      revisado: false,
      arquivo: 'fatura.csv',
      duplicadoDe: null,
      meta: null,
    });
    expect((await lerLancamento(banco, await idDe('LOJA EXEMPLO')))?.parcela).toBe('3/10');
  });

  it('mostra a meta à qual o lançamento está ligado', async () => {
    const id = await idDe('MERCADO EXEMPLO');
    const meta = await criarMeta(banco, { nome: 'Reserva', alvo: '1000', prazo: '', guardado: '' }, '2026-11-03');
    await ligarLancamento(banco, id, meta);
    expect((await lerLancamento(banco, id))?.meta).toBe('Reserva');
  });

  it('id inválido ou inexistente', async () => {
    expect(await lerLancamento(banco, Number.NaN)).toBeUndefined();
    expect(await lerLancamento(banco, -1)).toBeUndefined();
    expect(await lerLancamento(banco, 99999)).toBeUndefined();
    await expect(reabrirRevisao(banco, 99999)).rejects.toThrow(/não encontrado/);
  });

  it('dá para trocar a categoria de um lançamento já revisado', async () => {
    const id = await idDe('MERCADO EXEMPLO');
    await aprovarSugestoes(banco, [id]);
    expect(await lerLancamento(banco, id)).toMatchObject({ categoria: 'Mercado', revisado: true });
    await definirCategoria(banco, id, await categoria('Outros'));
    expect(await lerLancamento(banco, id)).toMatchObject({ categoria: 'Outros', origemCategoria: 'manual', revisado: true });
  });

  it('voltar para revisão: desfaz a escolha e restaura a sugestão automática', async () => {
    const id = await idDe('MERCADO EXEMPLO');
    await definirCategoria(banco, id, await categoria('Lazer'));
    expect(await naRevisao()).not.toContain(id);

    await reabrirRevisao(banco, id);
    expect(await lerLancamento(banco, id)).toMatchObject({ categoria: 'Mercado', origemCategoria: 'banco', revisado: false });
    expect(await naRevisao()).toContain(id);
  });

  it('voltar para revisão sem sugestão possível deixa sem categoria', async () => {
    const id = await idDe('HOTEL EXEMPLO; CENTRO');
    await banco.executar('update lancamentos set categoria_do_banco = null where id = ?', [id]);
    await definirCategoria(banco, id, await categoria('Viagens'));
    await reabrirRevisao(banco, id);
    expect(await lerLancamento(banco, id)).toMatchObject({ categoria: null, revisado: false });
  });
});
