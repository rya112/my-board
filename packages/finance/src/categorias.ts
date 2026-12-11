import type { BancoDoSubprojeto, ExecutorDoSubprojeto } from '@my-board/core';
import type { TipoConta } from './extrato.ts';
import {
  type Categoria,
  type Direcao,
  ehEstorno,
  limparDescricao,
  normalizarTexto,
  type OrigemCategoria,
  ordenarRegras,
  type Regra,
  sugerirCategoria,
  type TipoCategoria,
} from './regras.ts';

/** Categorias e revisão no banco do finance. */

export class ErroCategoria extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroCategoria';
  }
}

export async function listarCategorias(banco: ExecutorDoSubprojeto): Promise<Categoria[]> {
  const linhas = await banco.consultar<{ id: number; nome: string; tipo: TipoCategoria }>(
    'select id, nome, tipo from categorias order by posicao, nome',
  );
  return linhas.map((c) => ({ id: Number(c.id), nome: c.nome, tipo: c.tipo }));
}

export async function listarRegras(banco: ExecutorDoSubprojeto): Promise<Regra[]> {
  const linhas = await banco.consultar<{
    id: number;
    padrao: string;
    direcao: Direcao | null;
    tipo_conta: TipoConta | null;
    categoria_id: number;
    origem: Regra['origem'];
  }>('select id, padrao, direcao, tipo_conta, categoria_id, origem from regras');
  return linhas.map((r) => ({
    id: Number(r.id),
    padrao: r.padrao,
    direcao: r.direcao,
    tipoConta: r.tipo_conta,
    categoriaId: Number(r.categoria_id),
    origem: r.origem,
  }));
}

/** Os nomes (o atual e os antigos) de cada categoria, para achar pelo nome. */
export async function categoriasPorNome(banco: ExecutorDoSubprojeto): Promise<Map<string, number>> {
  const linhas = await banco.consultar<{ id: number; nome: string; apelidos: string }>('select id, nome, apelidos from categorias');
  const mapa = new Map<string, number>();
  for (const c of linhas) {
    let apelidos: unknown;
    try {
      apelidos = JSON.parse(c.apelidos);
    } catch {
      apelidos = [];
    }
    if (Array.isArray(apelidos)) for (const a of apelidos) if (typeof a === 'string') mapa.set(a, Number(c.id));
  }
  // O nome atual vence um apelido igual de outra categoria.
  for (const c of linhas) mapa.set(c.nome, Number(c.id));
  return mapa;
}

/** A compra que um estorno devolve: mesma conta, valor oposto, até 60 dias antes, já com categoria. A mais próxima vence. */
async function compraEstornada(
  tx: ExecutorDoSubprojeto,
  contaId: number,
  data: string,
  valor: number,
  estornoId: number,
): Promise<{ id: number; categoriaId: number } | undefined> {
  const [linha] = await tx.consultar<{ id: number; categoria_id: number }>(
    `select l.id, l.categoria_id from lancamentos l
     left join categorias c on c.id = l.categoria_id
     where l.conta_id = ? and l.valor = ? and l.categoria_id is not null and l.duplicado_de is null
       and l.data between date(?, '-60 days') and ? and l.id <> ?
       and coalesce(c.tipo, '') <> 'movimentacao'
     order by julianday(?) - julianday(l.data), l.id desc
     limit 1`,
    [contaId, -valor, data, data, estornoId, data],
  );
  return linha ? { id: Number(linha.id), categoriaId: Number(linha.categoria_id) } : undefined;
}

/**
 * Preenche a descrição limpa e as sugestões de categoria. Nunca mexe em lançamentos revisados
 * nem em categorias escolhidas à mão. Devolve quantos ganharam ou mudaram de sugestão.
 */
export async function categorizar(
  tx: ExecutorDoSubprojeto,
  opcoes: { soIds?: readonly number[]; passadaDeEstornos?: boolean } = {},
): Promise<number> {
  const [porNome, regras] = await Promise.all([categoriasPorNome(tx), listarRegras(tx)]);
  const ordenadas = ordenarRegras(regras);

  type Linha = {
    id: number;
    conta_id: number;
    data: string;
    descricao: string;
    valor: number;
    tipo: TipoConta;
    categoria_do_banco: string | null;
    descricao_limpa: string | null;
    categoria_id: number | null;
    regra_id: number | null;
    origem_categoria: string | null;
    estorno_de: number | null;
  };
  const sql = `select l.id, l.conta_id, l.data, l.descricao, l.valor, c.tipo, l.categoria_do_banco, l.descricao_limpa,
                      l.categoria_id, l.regra_id, l.origem_categoria, l.estorno_de
               from lancamentos l join contas c on c.id = l.conta_id
               where l.revisado = 0 and coalesce(l.origem_categoria, '') <> 'manual' and l.duplicado_de is null`;
  let linhas: Linha[] = [];
  if (opcoes.soIds) {
    // Em lotes: o SQLite limita os parâmetros de uma consulta.
    for (let i = 0; i < opcoes.soIds.length; i += 500) {
      const lote = opcoes.soIds.slice(i, i + 500);
      linhas.push(...(await tx.consultar<Linha>(`${sql} and l.id in (${lote.map(() => '?').join(', ')})`, lote)));
    }
  } else {
    linhas = await tx.consultar<Linha>(sql);
  }

  let mudaram = 0;
  let atualizados = 0;
  const estornosSemCompra: number[] = [];
  for (const r of linhas) {
    const entrada = { descricao: r.descricao, valor: Number(r.valor), tipoConta: r.tipo, categoriaDoBanco: r.categoria_do_banco };
    let s: { categoriaId: number; origem: OrigemCategoria; regraId?: number; estornoDe?: number } | undefined = sugerirCategoria(
      entrada,
      ordenadas,
      porNome,
    );
    // Estorno sem regra: herda a categoria da compra de mesmo valor, na mesma conta, até 60 dias antes.
    if (!s && ehEstorno(entrada)) {
      const compra = await compraEstornada(tx, Number(r.conta_id), r.data, Number(r.valor), Number(r.id));
      if (compra) s = { categoriaId: compra.categoriaId, origem: 'estorno', estornoDe: compra.id };
      else estornosSemCompra.push(Number(r.id));
    }
    // Sem regra, banco nem estorno: a sugestão que veio da IA do Jatobá, se houver, continua.
    if (!s && r.origem_categoria === 'ia' && r.categoria_id !== null) s = { categoriaId: Number(r.categoria_id), origem: 'ia' };
    const limpa = limparDescricao(r.descricao);
    const categoria = s?.categoriaId ?? null;
    const origem = s?.origem ?? null;
    const regra = s?.regraId ?? null;
    const estorno = s?.estornoDe ?? null;
    const atual = (v: number | null) => (v === null ? null : Number(v));
    if (
      limpa !== r.descricao_limpa ||
      categoria !== atual(r.categoria_id) ||
      origem !== r.origem_categoria ||
      regra !== atual(r.regra_id) ||
      estorno !== atual(r.estorno_de)
    ) {
      await tx.executar(
        'update lancamentos set descricao_limpa = ?, categoria_id = ?, origem_categoria = ?, regra_id = ?, estorno_de = ? where id = ?',
        [limpa, categoria, origem, regra, estorno, r.id],
      );
      atualizados++;
      if (categoria !== atual(r.categoria_id)) mudaram++;
    }
  }
  // A compra pode ter ganhado categoria agora, no mesmo lote do estorno: mais uma passada só para eles.
  if (!opcoes.passadaDeEstornos && estornosSemCompra.length > 0 && atualizados > 0) {
    mudaram += await categorizar(tx, { soIds: estornosSemCompra, passadaDeEstornos: true });
  }
  return mudaram;
}

export interface LinhaRevisao {
  readonly id: number;
  readonly data: string;
  readonly valor: number;
  readonly moeda: string;
  readonly descricao: string;
  readonly descricaoLimpa: string;
  readonly conta: string;
  readonly tipoConta: TipoConta;
  readonly categoriaId: number | null;
  readonly origemCategoria: OrigemCategoria | null;
  readonly padraoDaRegra: string | null;
  readonly categoriaDoBanco: string | null;
  readonly parcela: string | null;
  /** Data da compra estornada, quando a sugestão veio dela. */
  readonly dataDaCompraEstornada: string | null;
}

export async function listarParaRevisar(
  banco: ExecutorDoSubprojeto,
  { limite = 50 } = {},
): Promise<{ linhas: LinhaRevisao[]; total: number; comSugestao: number }> {
  const linhas = await banco.consultar<{
    id: number;
    data: string;
    valor: number;
    moeda: string;
    descricao: string;
    descricao_limpa: string | null;
    conta: string;
    tipo: TipoConta;
    categoria_id: number | null;
    origem_categoria: OrigemCategoria | null;
    padrao: string | null;
    categoria_do_banco: string | null;
    parcela_atual: number | null;
    parcela_total: number | null;
    data_compra: string | null;
  }>(
    `select l.id, l.data, l.valor, c.moeda, l.descricao, l.descricao_limpa, c.nome as conta, c.tipo, l.categoria_id,
            l.origem_categoria, r.padrao, l.categoria_do_banco, l.parcela_atual, l.parcela_total, p.data as data_compra
     from lancamentos l
     join contas c on c.id = l.conta_id
     left join regras r on r.id = l.regra_id
     left join lancamentos p on p.id = l.estorno_de
     where l.revisado = 0 and l.duplicado_de is null and l.suspeito_de is null
     order by (l.categoria_id is null) desc, l.data desc, l.id desc
     limit ?`,
    [limite],
  );
  const [contagem] = await banco.consultar<{ total: number; com_sugestao: number }>(
    `select count(*) as total, count(categoria_id) as com_sugestao from lancamentos
     where revisado = 0 and duplicado_de is null and suspeito_de is null`,
  );
  return {
    linhas: linhas.map((r) => ({
      id: Number(r.id),
      data: r.data,
      valor: Number(r.valor),
      moeda: r.moeda,
      descricao: r.descricao,
      descricaoLimpa: r.descricao_limpa ?? limparDescricao(r.descricao),
      conta: r.conta,
      tipoConta: r.tipo,
      categoriaId: r.categoria_id === null ? null : Number(r.categoria_id),
      origemCategoria: r.origem_categoria,
      padraoDaRegra: r.padrao,
      categoriaDoBanco: r.categoria_do_banco,
      parcela: r.parcela_atual ? `${r.parcela_atual}/${r.parcela_total}` : null,
      dataDaCompraEstornada: r.data_compra,
    })),
    total: Number(contagem?.total ?? 0),
    comSugestao: Number(contagem?.com_sugestao ?? 0),
  };
}

/** Cria a regra da pessoa, ou troca a categoria de uma que já existe com o mesmo padrão, direção e tipo de conta. */
export async function gravarRegra(
  tx: ExecutorDoSubprojeto,
  regra: { padrao: string; direcao: Direcao | null; tipoConta: TipoConta | null; categoriaId: number },
): Promise<number> {
  const [existente] = await tx.consultar<{ id: number }>(
    `select id from regras where padrao = ? and coalesce(direcao, '') = coalesce(?, '') and coalesce(tipo_conta, '') = coalesce(?, '')`,
    [regra.padrao, regra.direcao, regra.tipoConta],
  );
  if (existente) {
    await tx.executar(`update regras set categoria_id = ?, origem = 'usuario' where id = ?`, [regra.categoriaId, existente.id]);
    return Number(existente.id);
  }
  await tx.executar(`insert into regras (padrao, direcao, tipo_conta, categoria_id, origem) values (?, ?, ?, ?, 'usuario')`, [
    regra.padrao,
    regra.direcao,
    regra.tipoConta,
    regra.categoriaId,
  ]);
  const [linha] = await tx.consultar<{ id: number }>('select last_insert_rowid() as id');
  return Number(linha?.id);
}

/**
 * Categoria escolhida à mão para um lançamento, que fica revisado. Com `padraoDaRegra`, cria também
 * uma regra da pessoa (mesma direção e tipo de conta do lançamento) e reaplica as sugestões nos não
 * revisados. Devolve quantos outros mudaram.
 */
export async function definirCategoria(
  banco: BancoDoSubprojeto,
  lancamentoId: number,
  categoriaId: number,
  opcoes: { padraoDaRegra?: string } = {},
): Promise<{ outrosMudaram: number; regraCriada: boolean }> {
  return banco.transacao(async (tx) => {
    const [l] = await tx.consultar<{ valor: number; tipo: TipoConta }>(
      'select l.valor, c.tipo from lancamentos l join contas c on c.id = l.conta_id where l.id = ?',
      [lancamentoId],
    );
    if (!l) throw new ErroCategoria('Lançamento não encontrado.');
    const [categoria] = await tx.consultar('select id from categorias where id = ?', [categoriaId]);
    if (!categoria) throw new ErroCategoria('Categoria não encontrada.');

    await tx.executar(`update lancamentos set categoria_id = ?, origem_categoria = 'manual', regra_id = null, revisado = 1 where id = ?`, [
      categoriaId,
      lancamentoId,
    ]);

    if (opcoes.padraoDaRegra === undefined) return { outrosMudaram: 0, regraCriada: false };
    const padrao = normalizarTexto(opcoes.padraoDaRegra);
    if (padrao.length < 3) throw new ErroCategoria('O texto da regra precisa ter pelo menos 3 letras.');
    await gravarRegra(tx, { padrao, direcao: Number(l.valor) < 0 ? 'saida' : 'entrada', tipoConta: l.tipo, categoriaId });
    return { outrosMudaram: await categorizar(tx), regraCriada: true };
  });
}

/** Confirma as sugestões dos lançamentos indicados (só os que têm sugestão). Devolve quantos. */
export async function aprovarSugestoes(banco: ExecutorDoSubprojeto, ids: readonly number[]): Promise<number> {
  let n = 0;
  for (let i = 0; i < ids.length; i += 500) {
    const lote = ids.slice(i, i + 500);
    n += await banco.executar(
      `update lancamentos set revisado = 1 where id in (${lote.map(() => '?').join(', ')}) and categoria_id is not null and revisado = 0`,
      lote,
    );
  }
  return n;
}
