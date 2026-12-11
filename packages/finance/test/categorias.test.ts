import type { BancoDoSubprojeto } from '@my-board/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { aprovarSugestoes, categorizar, definirCategoria, listarCategorias, listarParaRevisar } from '../src/categorias.ts';
import { importarArquivo } from '../src/importacao.ts';
import { amostra, bancoDeTeste } from './apoio/banco.ts';
import { so } from './apoio/so.ts';

describe('categorias no banco', () => {
  let banco: BancoDoSubprojeto;
  const categoriaDe = async (descricao: string) =>
    (
      await banco.consultar<{ nome: string | null; origem: string | null; limpa: string | null }>(
        `select c.nome, l.origem_categoria as origem, l.descricao_limpa as limpa
         from lancamentos l left join categorias c on c.id = l.categoria_id where l.descricao = ?`,
        [descricao],
      )
    )[0];
  const idsDe = async (descricao: string) =>
    (await banco.consultar<{ id: number }>('select id from lancamentos where descricao = ? order by id', [descricao])).map((r) => r.id);
  const idDe = async (descricao: string) => so((await idsDe(descricao))[0], descricao);
  const categoria = async (nome: string) =>
    so(
      (await listarCategorias(banco)).find((c) => c.nome === nome),
      nome,
    ).id;

  beforeEach(async () => {
    banco = bancoDeTeste().banco;
    await importarArquivo(banco, 'conta.ofx', amostra('banco-exemplo-corrente.ofx'));
    await importarArquivo(banco, 'cartao.ofx', amostra('cartao-exemplo.ofx'));
    await importarArquivo(banco, 'fatura.csv', amostra('c6-fatura-exemplo.csv'));
  });

  it('as 25 categorias existem, nos três grupos', async () => {
    const categorias = await listarCategorias(banco);
    expect(categorias).toHaveLength(25);
    expect(categorias.filter((c) => c.tipo === 'movimentacao').map((c) => c.nome)).toEqual([
      'Transferência entre contas',
      'Pagamento de fatura',
      'Aporte em investimento',
      'Resgate de investimento',
    ]);
  });

  it('a importação já sugere pelas regras do sistema', async () => {
    expect(await categoriaDe('PAGAMENTO FATURA CARTAO EXEMPLO')).toMatchObject({ nome: 'Pagamento de fatura', origem: 'regra' });
    expect(await categoriaDe('PAGAMENTO RECEBIDO')).toMatchObject({ nome: 'Pagamento de fatura' });
    expect(await categoriaDe('APLICACAO CDB EXEMPLO')).toMatchObject({ nome: 'Aporte em investimento' });
    expect(await categoriaDe('CREDITO SALARIO EMPRESA EXEMPLO LTDA')).toMatchObject({ nome: 'Salário' });
  });

  it('e pela categoria do C6 na fatura', async () => {
    expect(await categoriaDe('MERCADO EXEMPLO')).toMatchObject({ nome: 'Mercado', origem: 'banco' });
    expect(await categoriaDe('HOTEL EXEMPLO; CENTRO')).toMatchObject({ nome: 'Lazer', origem: 'banco' });
  });

  it('grava a descrição limpa, sem perder a original', async () => {
    expect(await categoriaDe('COMPRA CARTAO DEBITO SUPERMERCADO EXEMPLO SAO PAULO')).toMatchObject({
      limpa: 'SUPERMERCADO EXEMPLO SAO PAULO',
      nome: null,
    });
  });

  it('escolha à mão com regra: vale para os parecidos e nunca é sobrescrita', async () => {
    const lazer = await categoria('Lazer');
    const assinaturas = await categoria('Assinaturas');
    const ids = await idsDe('STREAMING EXEMPLO');
    expect(ids.length).toBeGreaterThanOrEqual(3); // dois no OFX do cartão e um na fatura

    const r = await definirCategoria(banco, so(ids[0]), assinaturas, { padraoDaRegra: 'streaming exemplo' });
    expect(r.regraCriada).toBe(true);
    // O segundo do OFX ganha a categoria; o da fatura já tinha Assinaturas pela categoria do C6.
    expect(r.outrosMudaram).toBe(1);
    for (const id of ids) {
      expect(await banco.consultar('select categoria_id from lancamentos where id = ?', [id])).toEqual([{ categoria_id: assinaturas }]);
    }

    // Outra escolha à mão, sem regra, no segundo: continua manual depois de recategorizar.
    await definirCategoria(banco, so(ids[1]), lazer);
    await banco.transacao((tx) => categorizar(tx));
    expect(await banco.consultar('select categoria_id, origem_categoria, revisado from lancamentos where id = ?', [so(ids[1])])).toEqual([
      { categoria_id: lazer, origem_categoria: 'manual', revisado: 1 },
    ]);
  });

  it('a regra da pessoa vence a categoria do banco e a regra do sistema', async () => {
    const cafes = await idsDe('CAFE EXEMPLO');
    expect(await categoriaDe('CAFE EXEMPLO')).toMatchObject({ nome: 'Restaurantes e delivery', origem: 'banco' });
    await definirCategoria(banco, so(cafes[0]), await categoria('Outros'), { padraoDaRegra: 'CAFE EXEMPLO' });
    expect(
      await banco.consultar(
        'select c.nome, l.origem_categoria from lancamentos l join categorias c on c.id = l.categoria_id where l.id = ?',
        [so(cafes[1])],
      ),
    ).toEqual([{ nome: 'Outros', origem_categoria: 'regra' }]);

    const pagamentos = await idsDe('PAGAMENTO RECEBIDO');
    expect(pagamentos).toHaveLength(2);
    await definirCategoria(banco, so(pagamentos[0]), await categoria('Reembolsos'), { padraoDaRegra: 'PAGAMENTO RECEBIDO' });
    expect(
      await banco.consultar('select c.nome from lancamentos l join categorias c on c.id = l.categoria_id where l.id = ?', [
        so(pagamentos[1]),
      ]),
    ).toEqual([{ nome: 'Reembolsos' }]);
  });

  it('a mesma regra de novo troca a categoria, sem duplicar', async () => {
    const id = await idDe('POSTO EXEMPLO');
    await definirCategoria(banco, id, await categoria('Transporte'), { padraoDaRegra: 'POSTO EXEMPLO' });
    await definirCategoria(banco, id, await categoria('Outros'), { padraoDaRegra: 'posto exemplo' });
    expect(
      await banco.consultar(`select c.nome from regras r join categorias c on c.id = r.categoria_id where r.padrao = 'POSTO EXEMPLO'`),
    ).toEqual([{ nome: 'Outros' }]);
  });

  it('recusa regra curta demais e categoria inexistente, sem mudar nada', async () => {
    const id = await idDe('POSTO EXEMPLO');
    await expect(definirCategoria(banco, id, await categoria('Transporte'), { padraoDaRegra: 'ab' })).rejects.toThrow(/3 letras/);
    await expect(definirCategoria(banco, id, 99999)).rejects.toThrow(/Categoria não encontrada/);
    await expect(definirCategoria(banco, 99999, await categoria('Transporte'))).rejects.toThrow(/Lançamento não encontrado/);
    expect(await categoriaDe('POSTO EXEMPLO')).toMatchObject({ nome: null });
  });

  it('revisão: sem sugestão primeiro; aprovar marca só os que têm sugestão', async () => {
    const antes = await listarParaRevisar(banco, { limite: 100 });
    expect(antes.total).toBe(antes.linhas.length);
    const primeiraComSugestao = antes.linhas.findIndex((r) => r.categoriaId !== null);
    expect(antes.linhas.slice(primeiraComSugestao).every((r) => r.categoriaId !== null)).toBe(true);
    expect(antes.linhas.slice(0, primeiraComSugestao).every((r) => r.categoriaId === null)).toBe(true);

    const aprovados = await aprovarSugestoes(
      banco,
      antes.linhas.map((r) => r.id),
    );
    expect(aprovados).toBe(antes.comSugestao);
    const depois = await listarParaRevisar(banco, { limite: 100 });
    expect(depois.total).toBe(antes.total - antes.comSugestao);
    expect(depois.comSugestao).toBe(0);
  });

  it('lançamentos revisados não mudam quando surge uma regra nova', async () => {
    await aprovarSugestoes(banco, [await idDe('MERCADO EXEMPLO')]);
    await definirCategoria(banco, await idDe('LOJA EXEMPLO'), await categoria('Outros'), { padraoDaRegra: 'EXEMPLO' });
    expect(await categoriaDe('MERCADO EXEMPLO')).toMatchObject({ nome: 'Mercado' });
  });
});
