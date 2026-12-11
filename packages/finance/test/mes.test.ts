import type { BancoDoSubprojeto } from '@my-board/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { contarLancamentos, listarLancamentos } from '../src/importacao.ts';
import { lerMes, listarMeses, resumoDoMes, somarMeses } from '../src/mes.ts';
import { bancoDeTeste } from './apoio/banco.ts';
import { so } from './apoio/so.ts';

describe('somarMeses e lerMes', () => {
  it('navegam entre meses, inclusive na virada de ano', () => {
    expect(somarMeses('2026-11-01', -1)).toBe('2026-10-01');
    expect(somarMeses('2026-01-01', -1)).toBe('2025-12-01');
    expect(somarMeses('2026-12-01', 1)).toBe('2027-01-01');
    expect(lerMes('2026-11')).toBe('2026-11-01');
    expect(lerMes('2026-13')).toBeUndefined();
    expect(lerMes(undefined)).toBeUndefined();
  });
});

describe('resumo do mês', () => {
  let banco: BancoDoSubprojeto;
  const cat = async (nome: string) =>
    so((await banco.consultar<{ id: number }>('select id from categorias where nome = ?', [nome]))[0], nome).id;

  beforeAll(async () => {
    banco = bancoDeTeste().banco;
    await banco.executar(`insert into contas (id, tipo, origem, chave_hash, final, nome, moeda) values
      (1, 'conta', 'ofx', 'k1', '8554', 'Conta', 'BRL'),
      (2, 'cartao', 'c6-fatura', 'k2', null, 'Cartão C6', 'BRL'),
      (3, 'conta', 'wise', 'k3', null, 'Wise CLP', 'CLP')`);
    await banco.executar(`insert into importacoes (id, conta_id, arquivo, arquivo_sha256, formato, total, novos, repetidos) values
      (1, 1, 'conta.ofx', 'a', 'ofx', 0, 0, 0), (2, 2, 'fatura.csv', 'b', 'csv', 0, 0, 0), (3, 3, 'wise.csv', 'c', 'csv', 0, 0, 0)`);

    const [mercado, restaurante, impostos, salario, fatura, aporte] = await Promise.all(
      ['Mercado', 'Restaurantes e delivery', 'Impostos e taxas', 'Salário', 'Pagamento de fatura', 'Aporte em investimento'].map(cat),
    );
    let id = 0;
    const l = (
      conta: number,
      data: string,
      mes: string,
      valor: number,
      categoria: number | null | undefined,
      duplicadoDe: number | null = null,
    ) =>
      banco.executar(
        `insert into lancamentos (id, conta_id, importacao_id, impressao, data, mes, valor, descricao, tipo, categoria_id, duplicado_de)
         values (?, ?, ?, ?, ?, ?, ?, ?, 'OTHER', ?, ?)`,
        [++id, conta, conta, `h:${id}`, data, mes, valor, `L${id}`, categoria ?? null, duplicadoDe],
      );
    // Novembro
    await l(1, '2026-11-05', '2026-11-01', 800000, salario); // salário
    await l(1, '2026-11-06', '2026-11-01', -250000, fatura); // pagou a fatura (movimentação)
    await l(1, '2026-11-07', '2026-11-01', -100000, aporte); // aporte (movimentação)
    await l(1, '2026-11-08', '2026-11-01', -3000, null); // saída sem categoria
    await l(1, '2026-11-09', '2026-11-01', 1500, null); // entrada sem categoria
    await l(2, '2026-10-20', '2026-11-01', -40000, mercado); // compra de outubro, na fatura de novembro
    await l(2, '2026-10-24', '2026-11-01', -9800, impostos); // anuidade
    await l(2, '2026-10-24', '2026-11-01', 9800, impostos); // estorno da anuidade
    await l(2, '2026-10-25', '2026-11-01', 250000, fatura); // pagamento recebido no cartão
    await l(2, '2026-10-26', '2026-11-01', -6000, restaurante);
    await l(2, '2026-10-26', '2026-11-01', -6000, restaurante);
    await l(1, '2026-11-10', '2026-11-01', -6000, restaurante, 10); // cópia descartada: fora
    await l(3, '2026-11-11', '2026-11-01', -15000, mercado); // outra moeda: fora do resumo em BRL
    // Outubro e setembro, para a comparação
    await l(1, '2026-10-05', '2026-10-01', 800000, salario);
    await l(2, '2026-09-20', '2026-10-01', -20000, mercado);
    await l(1, '2026-09-05', '2026-09-01', 700000, salario);
    await l(2, '2026-08-20', '2026-09-01', -60000, mercado);
  });

  it('lista os meses com dados, do mais recente para o mais antigo, por moeda', async () => {
    expect(await listarMeses(banco)).toEqual(['2026-11-01', '2026-10-01', '2026-09-01']);
    expect(await listarMeses(banco, 'CLP')).toEqual(['2026-11-01']);
  });

  it('totais: movimentações e duplicados fora; estorno desconta; sem categoria entra', async () => {
    const s = await resumoDoMes(banco, '2026-11-01');
    expect(s.receitas).toBe(800000 + 1500);
    // mercado 40000 + restaurante 12000 + impostos 0 (anuidade estornada) + sem categoria 3000
    expect(s.despesas).toBe(40000 + 12000 + 0 + 3000);
    expect(s.saldo).toBe(801500 - 55000);
    expect(s.semCategoria).toEqual({ saidas: 3000, quantasSaidas: 1, entradas: 1500, quantasEntradas: 1 });
  });

  it('despesas por categoria, da maior para a menor', async () => {
    const s = await resumoDoMes(banco, '2026-11-01');
    expect(s.categoriasDeDespesa.map((c) => [c.nome, c.total, c.quantidade])).toEqual([
      ['Mercado', 40000, 1],
      ['Restaurantes e delivery', 12000, 2],
      ['Impostos e taxas', 0, 2],
    ]);
    expect(s.categoriasDeReceita.map((c) => [c.nome, c.total])).toEqual([['Salário', 800000]]);
  });

  it('movimentações mostram o que saiu e o que entrou', async () => {
    const s = await resumoDoMes(banco, '2026-11-01');
    const fatura = so(
      s.movimentacoes.find((m) => m.nome === 'Pagamento de fatura'),
      'fatura',
    );
    expect([fatura.saidas, fatura.entradas]).toEqual([250000, 250000]);
    expect(s.movimentacoes.find((m) => m.nome === 'Aporte em investimento')?.saidas).toBe(100000);
  });

  it('compara com a média dos meses anteriores com dados', async () => {
    const s = await resumoDoMes(banco, '2026-11-01');
    expect(s.mesesAnteriores).toEqual(['2026-10-01', '2026-09-01']);
    expect(s.categoriasDeDespesa.find((c) => c.nome === 'Mercado')?.mediaAnterior).toBe((20000 + 60000) / 2);
    expect(s.categoriasDeReceita.find((c) => c.nome === 'Salário')?.mediaAnterior).toBe((800000 + 700000) / 2);
    expect(s.categoriasDeDespesa.find((c) => c.nome === 'Restaurantes e delivery')?.mediaAnterior).toBe(0);
  });

  it('o mais antigo não tem com o que comparar', async () => {
    const s = await resumoDoMes(banco, '2026-09-01');
    expect(s.mesesAnteriores).toEqual([]);
    expect(s.categoriasDeDespesa[0]?.mediaAnterior).toBeUndefined();
  });

  it('mostra a cobertura de cada conta na moeda do resumo', async () => {
    const nov = await resumoDoMes(banco, '2026-11-01');
    expect(nov.cobertura.map((c) => [c.nome, c.quantidade])).toEqual([
      ['Cartão C6', 6],
      ['Conta', 5],
    ]);
  });

  it('filtros de Lançamentos por mês e categoria, sem cópias descartadas', async () => {
    const mercado = await cat('Mercado');
    expect(await contarLancamentos(banco, { mes: '2026-11-01' })).toBe(12);
    expect(await contarLancamentos(banco, { mes: '2026-11-01', categoria: mercado })).toBe(2);
    expect(await contarLancamentos(banco, { mes: '2026-11-01', categoria: 'sem' })).toBe(2);
    const linhas = await listarLancamentos(banco, { filtro: { mes: '2026-10-01', categoria: mercado } });
    expect(linhas.map((r) => r.data)).toEqual(['2026-09-20']);
  });
});
