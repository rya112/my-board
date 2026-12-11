import type { BancoDoSubprojeto, ExecutorDoSubprojeto } from '@my-board/core';
import { categorizar } from './categorias.ts';
import type { TipoConta } from './extrato.ts';
import type { OrigemCategoria } from './regras.ts';

/** Um lançamento com todos os detalhes, para a tela de edição. */
export interface DetalheDoLancamento {
  readonly id: number;
  readonly data: string;
  readonly mes: string;
  readonly valor: number;
  readonly moeda: string;
  readonly descricao: string;
  readonly descricaoLimpa: string | null;
  readonly tipo: string;
  readonly contaId: number;
  readonly conta: string;
  readonly tipoConta: TipoConta;
  /** O mês veio da fatura, não da data. */
  readonly porFatura: boolean;
  readonly parcela?: string;
  readonly finalCartao: string | null;
  readonly categoriaDoBanco: string | null;
  readonly estrangeiro?: { valor: number; moeda: string; cotacao: string | null };
  readonly categoriaId: number | null;
  readonly categoria: string | null;
  readonly origemCategoria: OrigemCategoria | null;
  readonly padraoDaRegra: string | null;
  readonly revisado: boolean;
  readonly arquivo: string;
  readonly importadoEm: string;
  readonly duplicadoDe: number | null;
  readonly suspeitoDe: number | null;
  readonly meta: string | null;
}

export async function lerLancamento(banco: ExecutorDoSubprojeto, id: number): Promise<DetalheDoLancamento | undefined> {
  if (!Number.isSafeInteger(id) || id <= 0) return undefined;
  const [r] = await banco.consultar<{
    id: number;
    data: string;
    mes: string;
    valor: number;
    moeda: string;
    descricao: string;
    descricao_limpa: string | null;
    tipo: string;
    conta_id: number;
    conta: string;
    tipo_conta: TipoConta;
    origem: string;
    parcela_atual: number | null;
    parcela_total: number | null;
    final_cartao: string | null;
    categoria_do_banco: string | null;
    valor_estrangeiro: number | null;
    moeda_estrangeira: string | null;
    cotacao: string | null;
    categoria_id: number | null;
    categoria: string | null;
    origem_categoria: OrigemCategoria | null;
    padrao: string | null;
    revisado: number;
    arquivo: string;
    importado_em: string;
    duplicado_de: number | null;
    suspeito_de: number | null;
    meta: string | null;
  }>(
    `select l.id, l.data, l.mes, l.valor, c.moeda, l.descricao, l.descricao_limpa, l.tipo,
            c.id as conta_id, c.nome as conta, c.tipo as tipo_conta, c.origem, l.parcela_atual, l.parcela_total, l.final_cartao,
            l.categoria_do_banco, l.valor_estrangeiro, l.moeda_estrangeira, l.cotacao, l.categoria_id, cat.nome as categoria,
            l.origem_categoria, r.padrao, l.revisado, i.arquivo, i.criada_em as importado_em, l.duplicado_de, l.suspeito_de,
            (select m.nome from movimentos_meta v join metas m on m.id = v.meta_id where v.lancamento_id = l.id) as meta
     from lancamentos l
     join contas c on c.id = l.conta_id
     join importacoes i on i.id = l.importacao_id
     left join categorias cat on cat.id = l.categoria_id
     left join regras r on r.id = l.regra_id
     where l.id = ?`,
    [id],
  );
  if (!r) return undefined;
  const numeroOuNulo = (v: number | null) => (v === null ? null : Number(v));
  return {
    id: Number(r.id),
    data: r.data,
    mes: r.mes,
    valor: Number(r.valor),
    moeda: r.moeda,
    descricao: r.descricao,
    descricaoLimpa: r.descricao_limpa,
    tipo: r.tipo,
    contaId: Number(r.conta_id),
    conta: r.conta,
    tipoConta: r.tipo_conta,
    porFatura: r.origem === 'c6-fatura',
    ...(r.parcela_atual ? { parcela: `${r.parcela_atual}/${r.parcela_total}` } : {}),
    finalCartao: r.final_cartao,
    categoriaDoBanco: r.categoria_do_banco,
    ...(r.valor_estrangeiro !== null
      ? { estrangeiro: { valor: Number(r.valor_estrangeiro), moeda: r.moeda_estrangeira ?? '', cotacao: r.cotacao } }
      : {}),
    categoriaId: numeroOuNulo(r.categoria_id),
    categoria: r.categoria,
    origemCategoria: r.origem_categoria,
    padraoDaRegra: r.padrao,
    revisado: r.revisado === 1,
    arquivo: r.arquivo,
    importadoEm: r.importado_em,
    duplicadoDe: numeroOuNulo(r.duplicado_de),
    suspeitoDe: numeroOuNulo(r.suspeito_de),
    meta: r.meta,
  };
}

/**
 * Desfaz a revisão: tira a categoria escolhida e devolve o lançamento para a Revisar, já com a
 * sugestão automática (regra, categoria do banco ou estorno), se houver.
 */
export async function reabrirRevisao(banco: BancoDoSubprojeto, id: number): Promise<void> {
  await banco.transacao(async (tx) => {
    const n = await tx.executar(
      `update lancamentos set categoria_id = null, origem_categoria = null, regra_id = null, estorno_de = null, revisado = 0
       where id = ? and duplicado_de is null`,
      [id],
    );
    if (n === 0) throw new Error('Lançamento não encontrado.');
    await categorizar(tx, { soIds: [id] });
  });
}
