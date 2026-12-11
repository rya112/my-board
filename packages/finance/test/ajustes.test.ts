import type { BancoDoSubprojeto } from '@my-board/core';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  apagarCategoria,
  apagarRegra,
  criarCategoria,
  criarRegra,
  editarCategoria,
  editarRegra,
  listarContas,
  listarDetalhesDasRegras,
  listarUsoDasCategorias,
  renomearConta,
} from '../src/ajustes.ts';
import { aprovarSugestoes, categorizar, definirCategoria, listarCategorias } from '../src/categorias.ts';
import { importarArquivo } from '../src/importacao.ts';
import { amostra, bancoDeTeste } from './apoio/banco.ts';
import { so } from './apoio/so.ts';

describe('ajustes', () => {
  let banco: BancoDoSubprojeto;
  const idDaCategoria = async (nome: string) => (await listarCategorias(banco)).find((c) => c.nome === nome)?.id;
  const categoria = async (nome: string) => so(await idDaCategoria(nome), nome);
  const categoriaDe = async (descricao: string) =>
    so(
      (
        await banco.consultar<{ nome: string | null; origem: string | null; revisado: number }>(
          `select c.nome, l.origem_categoria as origem, l.revisado from lancamentos l left join categorias c on c.id = l.categoria_id
           where l.descricao = ? order by l.id limit 1`,
          [descricao],
        )
      )[0],
      descricao,
    );
  const idDe = async (descricao: string) =>
    Number(
      so(
        (await banco.consultar<{ id: number }>('select id from lancamentos where descricao = ? order by id limit 1', [descricao]))[0],
        descricao,
      ).id,
    );
  const regra = async (padrao: string) =>
    so(
      (await listarDetalhesDasRegras(banco)).find((r) => r.padrao === padrao),
      padrao,
    );

  beforeEach(async () => {
    banco = bancoDeTeste().banco;
    await importarArquivo(banco, 'conta.ofx', amostra('banco-exemplo-corrente.ofx'));
    await importarArquivo(banco, 'fatura.csv', amostra('c6-fatura-exemplo.csv'));
  });

  describe('categorias', () => {
    it('lista com quantos lançamentos e regras cada uma tem', async () => {
      const uso = await listarUsoDasCategorias(banco);
      expect(uso).toHaveLength(25);
      const fatura = so(
        uso.find((c) => c.nome === 'Pagamento de fatura'),
        'fatura',
      );
      expect(fatura.regras).toBe(2);
      expect(fatura.lancamentos).toBeGreaterThanOrEqual(2);
    });

    it('cria no fim do grupo e recusa nome repetido (sem diferenciar maiúsculas nem acento maiúsculo), vazio ou tipo inválido', async () => {
      const novo = await criarCategoria(banco, { nome: '  Seguros  ', tipo: 'despesa' });
      const despesas = (await listarUsoDasCategorias(banco)).filter((c) => c.tipo === 'despesa');
      expect(despesas.at(-1)).toMatchObject({ id: novo, nome: 'Seguros' });
      await expect(criarCategoria(banco, { nome: 'seguros', tipo: 'despesa' })).rejects.toThrow(/Já existe/);
      await expect(criarCategoria(banco, { nome: 'SAÚDE', tipo: 'despesa' })).rejects.toThrow(/Já existe/);
      await expect(criarCategoria(banco, { nome: ' ', tipo: 'despesa' })).rejects.toThrow(/2 a 40/);
      await expect(criarCategoria(banco, { nome: 'Xyz', tipo: 'outro' })).rejects.toThrow(/Tipo/);
    });

    it('renomear mantém as sugestões vindas da categoria do C6', async () => {
      await editarCategoria(banco, await categoria('Mercado'), { nome: 'Supermercado', tipo: 'despesa' });
      await categorizar(banco);
      expect(await categoriaDe('MERCADO EXEMPLO')).toMatchObject({ nome: 'Supermercado', origem: 'banco' });
    });

    it('renomear duas vezes continua reconhecendo o nome original', async () => {
      const novo = await criarCategoria(banco, { nome: 'Feira', tipo: 'despesa' });
      await editarCategoria(banco, novo, { nome: 'Hortifruti', tipo: 'despesa' });
      await editarCategoria(banco, novo, { nome: 'Sacolão', tipo: 'despesa' });
      const [linha] = await banco.consultar<{ apelidos: string }>('select apelidos from categorias where id = ?', [novo]);
      expect(JSON.parse(so(linha, 'categoria').apelidos)).toEqual(['Feira', 'Hortifruti']);
    });

    it('mudar o tipo leva a categoria para o outro grupo', async () => {
      const outros = await categoria('Outros');
      await editarCategoria(banco, outros, { nome: 'Outros', tipo: 'movimentacao' });
      const uso = await listarUsoDasCategorias(banco);
      expect(uso.filter((c) => c.tipo === 'movimentacao').at(-1)?.id).toBe(outros);
    });

    it('apagar movendo: lançamentos, revisão e regras vão para a outra; sugestões do C6 também', async () => {
      const mercado = await categoria('Mercado');
      const compras = await categoria('Compras');
      await aprovarSugestoes(banco, [await idDe('MERCADO EXEMPLO')]);
      await criarRegra(banco, { padrao: 'padaria', direcao: '', tipoConta: '', categoriaId: mercado });

      const movidos = await apagarCategoria(banco, mercado, { moverPara: compras });
      expect(movidos).toBeGreaterThanOrEqual(1);
      expect(await idDaCategoria('Mercado')).toBeUndefined();
      expect(await categoriaDe('MERCADO EXEMPLO')).toMatchObject({ nome: 'Compras', revisado: 1 });
      expect((await regra('PADARIA')).categoria).toBe('Compras');

      // Uma fatura nova: "Supermercados..." do C6 agora vai para Compras.
      await importarArquivo(
        banco,
        'outra.csv',
        new TextEncoder().encode(
          'Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)\r\n' +
            '05/11/2026;T;1111;Supermercados / Mercearia / Padarias / Lojas de Conveniência;OUTRO MERCADO;Única;0;0;50.00',
        ),
      );
      expect(await categoriaDe('OUTRO MERCADO')).toMatchObject({ nome: 'Compras', origem: 'banco' });
    });

    it('apagar sem mover: lançamentos voltam para a revisão, sem categoria', async () => {
      const mercado = await categoria('Mercado');
      await definirCategoria(banco, await idDe('MERCADO EXEMPLO'), mercado);
      await apagarCategoria(banco, mercado);
      expect(await categoriaDe('MERCADO EXEMPLO')).toMatchObject({ nome: null, revisado: 0 });
    });

    it('recusa mover para ela mesma ou para categoria inexistente', async () => {
      const mercado = await categoria('Mercado');
      await expect(apagarCategoria(banco, mercado, { moverPara: mercado })).rejects.toThrow(/outra categoria/);
      await expect(apagarCategoria(banco, mercado, { moverPara: 99999 })).rejects.toThrow(/não existe/);
      await expect(apagarCategoria(banco, 99999)).rejects.toThrow(/não encontrada/);
      expect(await idDaCategoria('Mercado')).toBe(mercado);
    });
  });

  describe('regras', () => {
    it('lista as da pessoa primeiro, com quantos lançamentos cada uma classifica', async () => {
      await criarRegra(banco, {
        padrao: 'Energia exemplo',
        direcao: 'saida',
        tipoConta: 'conta',
        categoriaId: await categoria('Contas da casa'),
      });
      const regras = await listarDetalhesDasRegras(banco);
      expect(regras[0]).toMatchObject({
        padrao: 'ENERGIA EXEMPLO',
        origem: 'usuario',
        categoria: 'Contas da casa',
        casos: 1,
        direcao: 'saida',
        tipoConta: 'conta',
      });
      expect(regras.find((r) => r.padrao === 'FATURA')).toMatchObject({ origem: 'sistema', casos: 1 });
    });

    it('criar aplica na hora; editar muda a sugestão; apagar tira', async () => {
      const casa = await categoria('Contas da casa');
      const outros = await categoria('Outros');
      expect(await criarRegra(banco, { padrao: 'ENERGIA', direcao: '', tipoConta: '', categoriaId: casa })).toBe(1);
      expect(await categoriaDe('DEB AUTOMATICO ENERGIA EXEMPLO')).toMatchObject({ nome: 'Contas da casa', origem: 'regra' });

      const energia = await regra('ENERGIA');
      await editarRegra(banco, energia.id, { padrao: 'ENERGIA', direcao: 'saida', tipoConta: 'conta', categoriaId: outros });
      expect(await categoriaDe('DEB AUTOMATICO ENERGIA EXEMPLO')).toMatchObject({ nome: 'Outros' });

      await apagarRegra(banco, energia.id);
      expect(await categoriaDe('DEB AUTOMATICO ENERGIA EXEMPLO')).toMatchObject({ nome: null, origem: null });
      await expect(apagarRegra(banco, energia.id)).rejects.toThrow(/não encontrada/);
    });

    it('criar de novo com os mesmos filtros troca a categoria em vez de duplicar', async () => {
      await criarRegra(banco, { padrao: 'ENERGIA', direcao: '', tipoConta: '', categoriaId: await categoria('Contas da casa') });
      await criarRegra(banco, { padrao: 'energia', direcao: '', tipoConta: '', categoriaId: await categoria('Outros') });
      const energia = (await listarDetalhesDasRegras(banco)).filter((r) => r.padrao === 'ENERGIA');
      expect(energia.map((r) => r.categoria)).toEqual(['Outros']);
    });

    it('nunca muda o que foi escolhido à mão ou revisado', async () => {
      await definirCategoria(banco, await idDe('DEB AUTOMATICO ENERGIA EXEMPLO'), await categoria('Lazer'));
      await criarRegra(banco, { padrao: 'ENERGIA', direcao: '', tipoConta: '', categoriaId: await categoria('Contas da casa') });
      expect(await categoriaDe('DEB AUTOMATICO ENERGIA EXEMPLO')).toMatchObject({ nome: 'Lazer', origem: 'manual' });

      await aprovarSugestoes(banco, [await idDe('PAGAMENTO FATURA CARTAO EXEMPLO')]);
      await apagarRegra(banco, (await regra('FATURA')).id);
      expect(await categoriaDe('PAGAMENTO FATURA CARTAO EXEMPLO')).toMatchObject({ nome: 'Pagamento de fatura', revisado: 1 });
    });

    it('editar uma regra do sistema a torna da pessoa', async () => {
      const fatura = await regra('FATURA');
      await editarRegra(banco, fatura.id, { padrao: 'FATURA', direcao: 'saida', tipoConta: 'conta', categoriaId: fatura.categoriaId });
      expect((await listarDetalhesDasRegras(banco)).find((r) => r.id === fatura.id)?.origem).toBe('usuario');
    });

    it('recusa texto curto, filtro inválido, categoria inexistente e regra repetida', async () => {
      const casa = await categoria('Contas da casa');
      await expect(criarRegra(banco, { padrao: 'ab', direcao: '', tipoConta: '', categoriaId: casa })).rejects.toThrow(/3 letras/);
      await expect(criarRegra(banco, { padrao: 'abc', direcao: 'lado', tipoConta: '', categoriaId: casa })).rejects.toThrow(/Filtro/);
      await expect(criarRegra(banco, { padrao: 'abc', direcao: '', tipoConta: '', categoriaId: 99999 })).rejects.toThrow(
        /Categoria não encontrada/,
      );
      await criarRegra(banco, { padrao: 'ENERGIA', direcao: '', tipoConta: '', categoriaId: casa });
      const iof = await regra('IOF');
      await expect(editarRegra(banco, iof.id, { padrao: 'energia', direcao: '', tipoConta: '', categoriaId: casa })).rejects.toThrow(
        /Já existe outra regra/,
      );
    });
  });

  describe('contas', () => {
    it('lista e renomeia', async () => {
      const conta = so(
        (await listarContas(banco)).find((c) => c.tipo === 'conta'),
        'conta',
      );
      expect(conta).toMatchObject({ nome: 'Conta final 0000', lancamentos: 7, moeda: 'BRL' });
      await renomearConta(banco, conta.id, '  Conta corrente ');
      expect((await listarContas(banco)).find((c) => c.id === conta.id)?.nome).toBe('Conta corrente');
      await expect(renomearConta(banco, conta.id, 'x')).rejects.toThrow(/2 a 40/);
      await expect(renomearConta(banco, 99999, 'Nome')).rejects.toThrow(/não encontrada/);
    });
  });
});
