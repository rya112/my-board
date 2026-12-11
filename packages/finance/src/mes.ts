import type { ExecutorDoSubprojeto } from '@my-board/core';
import type { TipoConta } from './extrato.ts';
import type { TipoCategoria } from './regras.ts';

/**
 * Resumo de um mês de competência (coluna `mes`: na conta, o mês da data; no cartão, o mês de
 * vencimento da fatura). Cópias de duplicados ficam de fora. Só entram contas na moeda pedida.
 *
 * Valores na menor unidade da moeda. Despesas e saídas são positivas aqui (quanto saiu).
 */

export interface TotalDaCategoria {
  readonly categoriaId: number;
  readonly nome: string;
  readonly tipo: TipoCategoria;
  /** Quanto saiu (despesa) ou entrou (receita/movimentação), já com estornos descontados. */
  readonly total: number;
  readonly quantidade: number;
  /** Separado por sinal: útil nas movimentações (pagar a fatura sai da conta e entra no cartão). */
  readonly saidas: number;
  readonly entradas: number;
  /** Média dos meses anteriores com dados (até 3); undefined se não houver. */
  readonly mediaAnterior?: number;
}

export interface ResumoDoMes {
  readonly mes: string;
  readonly moeda: string;
  readonly receitas: number;
  readonly despesas: number;
  readonly saldo: number;
  readonly categoriasDeDespesa: TotalDaCategoria[];
  readonly categoriasDeReceita: TotalDaCategoria[];
  readonly movimentacoes: TotalDaCategoria[];
  readonly semCategoria: { saidas: number; quantasSaidas: number; entradas: number; quantasEntradas: number };
  /** Contas com e sem lançamentos neste mês. */
  readonly cobertura: { contaId: number; nome: string; tipo: TipoConta; quantidade: number }[];
  readonly mesesAnteriores: string[];
}

/** Evita "-0" (que apareceria como "−R$ 0,00"). */
const semZeroNegativo = (n: number) => (n === 0 ? 0 : n);

/** "2026-11-01" → "2026-10-01". */
export function somarMeses(mes: string, delta: number): string {
  const d = new Date(`${mes.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 10);
}

/** "2026-11" ou "2026-11-15" → "2026-11-01"; undefined se inválido. */
export function lerMes(valor: string | undefined): string | undefined {
  const m = valor?.match(/^(\d{4})-(\d{2})/);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return undefined;
  return `${m[1]}-${m[2]}-01`;
}

/** Meses que têm lançamentos, do mais recente para o mais antigo. */
export async function listarMeses(banco: ExecutorDoSubprojeto, moeda = 'BRL'): Promise<string[]> {
  const linhas = await banco.consultar<{ mes: string }>(
    `select distinct l.mes from lancamentos l join contas c on c.id = l.conta_id
     where l.duplicado_de is null and c.moeda = ?
     order by 1 desc`,
    [moeda],
  );
  return linhas.map((r) => r.mes);
}

export async function resumoDoMes(banco: ExecutorDoSubprojeto, mes: string, moeda = 'BRL'): Promise<ResumoDoMes> {
  const todos = await listarMeses(banco, moeda);
  const mesesAnteriores = todos.filter((m) => m < mes).slice(0, 3);
  const meses = [mes, ...mesesAnteriores];

  const linhas = await banco.consultar<{
    mes: string;
    categoria_id: number | null;
    nome: string | null;
    tipo: TipoCategoria | null;
    positivo: number;
    total: number;
    n: number;
  }>(
    `select l.mes, cat.id as categoria_id, cat.nome, cat.tipo, l.valor > 0 as positivo, sum(l.valor) as total, count(*) as n
     from lancamentos l
     join contas c on c.id = l.conta_id
     left join categorias cat on cat.id = l.categoria_id
     where l.duplicado_de is null and c.moeda = ? and l.mes in (${meses.map(() => '?').join(', ')})
     group by 1, 2, 3, 4, 5`,
    [moeda, ...meses],
  );

  // Categoria: soma de tudo (estornos descontam). Sem categoria: separado por sinal.
  type Fatia = { total: number; quantidade: number; saidas: number; entradas: number };
  const porCategoria = new Map<number, { nome: string; tipo: TipoCategoria; porMes: Map<string, Fatia> }>();
  const semCategoria = { saidas: 0, quantasSaidas: 0, entradas: 0, quantasEntradas: 0 };
  for (const r of linhas) {
    const total = Number(r.total);
    const quantidade = Number(r.n);
    if (r.categoria_id === null || r.nome === null || r.tipo === null) {
      if (r.mes !== mes) continue;
      if (Number(r.positivo) === 1) {
        semCategoria.entradas += total;
        semCategoria.quantasEntradas += quantidade;
      } else {
        semCategoria.saidas += -total;
        semCategoria.quantasSaidas += quantidade;
      }
      continue;
    }
    const id = Number(r.categoria_id);
    let item = porCategoria.get(id);
    if (!item) {
      item = { nome: r.nome, tipo: r.tipo, porMes: new Map() };
      porCategoria.set(id, item);
    }
    const fatia = item.porMes.get(r.mes) ?? { total: 0, quantidade: 0, saidas: 0, entradas: 0 };
    fatia.total += total;
    fatia.quantidade += quantidade;
    if (total < 0) fatia.saidas += -total;
    else fatia.entradas += total;
    item.porMes.set(r.mes, fatia);
  }

  const totais: TotalDaCategoria[] = [];
  for (const [categoriaId, item] of porCategoria) {
    const atual = item.porMes.get(mes);
    if (!atual) continue;
    // Despesa: quanto saiu (sinal invertido). Receita e movimentação: o valor como está.
    const sinal = item.tipo === 'despesa' ? -1 : 1;
    const anteriores = mesesAnteriores.map((m) => item.porMes.get(m)?.total ?? 0);
    totais.push({
      categoriaId,
      nome: item.nome,
      tipo: item.tipo,
      total: semZeroNegativo(sinal * atual.total),
      quantidade: atual.quantidade,
      saidas: atual.saidas,
      entradas: atual.entradas,
      ...(mesesAnteriores.length
        ? { mediaAnterior: semZeroNegativo(Math.round((sinal * anteriores.reduce((a, b) => a + b, 0)) / mesesAnteriores.length)) }
        : {}),
    });
  }
  const peloTotal = (a: TotalDaCategoria, b: TotalDaCategoria) =>
    Math.abs(b.total) - Math.abs(a.total) || a.nome.localeCompare(b.nome, 'pt-BR');
  const categoriasDeDespesa = totais.filter((t) => t.tipo === 'despesa').sort(peloTotal);
  const categoriasDeReceita = totais.filter((t) => t.tipo === 'receita').sort(peloTotal);
  const movimentacoes = totais.filter((t) => t.tipo === 'movimentacao').sort((a, b) => b.saidas + b.entradas - (a.saidas + a.entradas));

  const despesas = categoriasDeDespesa.reduce((s, t) => s + t.total, 0) + semCategoria.saidas;
  const receitas = categoriasDeReceita.reduce((s, t) => s + t.total, 0) + semCategoria.entradas;

  const cobertura = await banco.consultar<{ id: number; nome: string; tipo: TipoConta; n: number }>(
    `select c.id, c.nome, c.tipo,
            (select count(*) from lancamentos l where l.conta_id = c.id and l.mes = ? and l.duplicado_de is null) as n
     from contas c where c.moeda = ?
     order by c.tipo, c.nome`,
    [mes, moeda],
  );

  return {
    mes,
    moeda,
    receitas,
    despesas,
    saldo: receitas - despesas,
    categoriasDeDespesa,
    categoriasDeReceita,
    movimentacoes,
    semCategoria,
    cobertura: cobertura.map((c) => ({ contaId: Number(c.id), nome: c.nome, tipo: c.tipo, quantidade: Number(c.n) })),
    mesesAnteriores,
  };
}
