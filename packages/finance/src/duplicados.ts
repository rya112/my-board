import type { ExecutorDoSubprojeto } from '@my-board/core';

/**
 * Possíveis duplicados: o C6 às vezes muda o texto de um lançamento entre uma exportação e outra,
 * e aí o conteúdo não bate e a cópia entra. A importação marca como suspeito todo lançamento novo
 * com mesma conta, data e valor de um já existente (de outro arquivo) e texto diferente. Quem
 * decide é a pessoa.
 */

export class ErroDuplicado extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroDuplicado';
  }
}

const mesmoTexto = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();

/**
 * Marca suspeitos entre os recém-inseridos. `impressoesDoArquivo` são as de todos os lançamentos
 * do arquivo: se ele também trouxe o lançamento antigo, os dois existem de verdade (duas entradas
 * iguais no mesmo dia) e não há suspeita. Devolve quantos foram marcados.
 */
export async function marcarSuspeitos(
  tx: ExecutorDoSubprojeto,
  inseridos: readonly number[],
  impressoesDoArquivo: readonly string[],
): Promise<number> {
  const doArquivo = new Set(impressoesDoArquivo);
  let marcados = 0;
  for (const id of inseridos) {
    const [novo] = await tx.consultar<{ conta_id: number; data: string; valor: number; importacao_id: number; descricao: string }>(
      'select conta_id, data, valor, importacao_id, descricao from lancamentos where id = ?',
      [id],
    );
    if (!novo) continue;
    const candidatos = await tx.consultar<{ id: number; descricao: string; impressao: string }>(
      `select id, descricao, impressao from lancamentos
       where conta_id = ? and data = ? and valor = ? and importacao_id <> ? and duplicado_de is null and suspeito_de is null
       order by id`,
      [novo.conta_id, novo.data, novo.valor, novo.importacao_id],
    );
    const original = candidatos.find((c) => !mesmoTexto(c.descricao, novo.descricao) && !doArquivo.has(c.impressao));
    if (original) {
      await tx.executar('update lancamentos set suspeito_de = ? where id = ?', [original.id, id]);
      marcados++;
    }
  }
  return marcados;
}

export interface ParSuspeito {
  readonly id: number;
  readonly data: string;
  readonly valor: number;
  readonly moeda: string;
  readonly conta: string;
  readonly descricao: string;
  readonly arquivo: string;
  readonly original: { id: number; descricao: string; arquivo: string; categoria: string | null; revisado: boolean };
}

export async function listarSuspeitos(banco: ExecutorDoSubprojeto): Promise<ParSuspeito[]> {
  const linhas = await banco.consultar<{
    id: number;
    data: string;
    valor: number;
    moeda: string;
    conta: string;
    descricao: string;
    arquivo: string;
    o_id: number;
    o_descricao: string;
    o_arquivo: string;
    o_categoria: string | null;
    o_revisado: number;
  }>(
    `select n.id, n.data, n.valor, c.moeda, c.nome as conta, coalesce(n.descricao_limpa, n.descricao) as descricao, ni.arquivo,
            o.id as o_id, coalesce(o.descricao_limpa, o.descricao) as o_descricao, oi.arquivo as o_arquivo,
            cat.nome as o_categoria, o.revisado as o_revisado
     from lancamentos n
     join lancamentos o on o.id = n.suspeito_de
     join contas c on c.id = n.conta_id
     join importacoes ni on ni.id = n.importacao_id
     join importacoes oi on oi.id = o.importacao_id
     left join categorias cat on cat.id = o.categoria_id
     where n.duplicado_de is null
     order by n.data desc, n.id`,
  );
  return linhas.map((r) => ({
    id: Number(r.id),
    data: r.data,
    valor: Number(r.valor),
    moeda: r.moeda,
    conta: r.conta,
    descricao: r.descricao,
    arquivo: r.arquivo,
    original: {
      id: Number(r.o_id),
      descricao: r.o_descricao,
      arquivo: r.o_arquivo,
      categoria: r.o_categoria,
      revisado: r.o_revisado === 1,
    },
  }));
}

/**
 * Decide um suspeito.
 * - 'duplicado': o novo vira cópia do antigo e sai de listas e somas (o antigo fica como está).
 * - 'distinto': são lançamentos diferentes; a suspeita sai.
 */
export async function resolverSuspeito(banco: ExecutorDoSubprojeto, id: number, decisao: 'duplicado' | 'distinto'): Promise<void> {
  const [linha] = await banco.consultar<{ suspeito_de: number | null }>('select suspeito_de from lancamentos where id = ?', [id]);
  if (!linha?.suspeito_de) throw new ErroDuplicado('Este lançamento não está marcado como possível duplicado.');
  if (decisao === 'duplicado') {
    await banco.executar(
      `update lancamentos set duplicado_de = suspeito_de, suspeito_de = null, revisado = 1,
         categoria_id = null, origem_categoria = null, regra_id = null
       where id = ?`,
      [id],
    );
  } else {
    await banco.executar('update lancamentos set suspeito_de = null where id = ?', [id]);
  }
}

export async function contarSuspeitos(banco: ExecutorDoSubprojeto): Promise<number> {
  const [linha] = await banco.consultar<{ n: number }>(
    'select count(*) as n from lancamentos where suspeito_de is not null and duplicado_de is null',
  );
  return Number(linha?.n ?? 0);
}
