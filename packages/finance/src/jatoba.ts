import type { BancoDoSubprojeto, ExecutorDoSubprojeto, ValorDoBanco } from '@my-board/core';
import { resumoDoMes } from './mes.ts';

/**
 * Trazer os dados do Jatobá: o arquivo que `scripts/exportar-jatoba.sql` gera no Postgres do Jatobá
 * substitui tudo o que está no banco do finance. Junto vêm os totais de cada mês calculados lá; depois
 * de gravar, o resumo do mês é refeito aqui e comparado. Se um mês não bater, nada fica gravado.
 */

export const FORMATO_JATOBA = 'jatoba-para-my-board';
export const MAX_BYTES_JATOBA = 50 * 1024 * 1024;

export class ErroJatoba extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroJatoba';
  }
}

/** Colunas de cada tabela, na ordem em que as tabelas são gravadas (quem é referido vem antes). */
const COLUNAS = {
  contas: ['id', 'tipo', 'origem', 'chave_hash', 'final', 'nome', 'moeda', 'criada_em'],
  importacoes: [
    'id',
    'conta_id',
    'arquivo',
    'arquivo_sha256',
    'formato',
    'primeira_data',
    'ultima_data',
    'total',
    'novos',
    'repetidos',
    'avisos',
    'criada_em',
  ],
  categorias: ['id', 'nome', 'tipo', 'posicao', 'apelidos'],
  regras: ['id', 'padrao', 'direcao', 'tipo_conta', 'categoria_id', 'origem', 'criada_em'],
  lancamentos: [
    'id',
    'conta_id',
    'importacao_id',
    'impressao',
    'id_externo',
    'data',
    'mes',
    'valor',
    'descricao',
    'tipo',
    'parcela_atual',
    'parcela_total',
    'final_cartao',
    'categoria_do_banco',
    'valor_estrangeiro',
    'moeda_estrangeira',
    'cotacao',
    'descricao_limpa',
    'categoria_id',
    'origem_categoria',
    'regra_id',
    'revisado',
    'duplicado_de',
    'suspeito_de',
    'estorno_de',
    'criado_em',
  ],
  metas: ['id', 'nome', 'alvo', 'prazo', 'arquivada', 'criada_em'],
  movimentos_meta: ['id', 'meta_id', 'data', 'valor', 'nota', 'inicial', 'lancamento_id', 'criado_em'],
  assinaturas_ignoradas: ['chave', 'nome', 'criada_em'],
} as const;

type Tabela = keyof typeof COLUNAS;
const TABELAS = Object.keys(COLUNAS) as Tabela[];
type Linha = Readonly<Record<string, ValorDoBanco>>;

/** Lançamentos que apontam para outros lançamentos: gravados depois de todos existirem. */
const REFERENCIAS_ENTRE_LANCAMENTOS = ['duplicado_de', 'suspeito_de', 'estorno_de'] as const;

/** Totais de um mês numa moeda, em centavos. */
export interface TotaisDoMes {
  readonly receitas: number;
  readonly despesas: number;
  readonly lancamentos: number;
}

export interface ExportacaoDoJatoba {
  readonly exportadoEm: string;
  readonly tabelas: Readonly<Record<Tabela, readonly Linha[]>>;
  readonly conferencia: readonly (TotaisDoMes & { readonly mes: string; readonly moeda: string })[];
}

export interface MesConferido {
  readonly mes: string;
  readonly moeda: string;
  readonly jatoba: TotaisDoMes;
  readonly aqui: TotaisDoMes;
  readonly bate: boolean;
}

/** Os totais de algum mês não bateram: a importação foi desfeita. */
export class ErroConferencia extends ErroJatoba {
  readonly meses: readonly MesConferido[];
  constructor(meses: readonly MesConferido[]) {
    const errados = meses.filter((m) => !m.bate).length;
    super(
      `${errados === 1 ? '1 mês não bateu' : `${errados} meses não bateram`} com o Jatobá. Nada foi gravado; o que estava aqui continua igual.`,
    );
    this.name = 'ErroConferencia';
    this.meses = meses;
  }
}

export interface ResultadoDoJatoba {
  readonly contas: number;
  readonly lancamentos: number;
  readonly metas: number;
  readonly regras: number;
  readonly meses: readonly MesConferido[];
}

const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const ehValor = (v: unknown): v is ValorDoBanco => v === null || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));
const ehInteiro = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);

/** Lê e confere a forma do arquivo exportado. Não toca no banco. */
export function lerExportacaoDoJatoba(texto: string): ExportacaoDoJatoba {
  let dados: unknown;
  try {
    dados = JSON.parse(texto);
  } catch {
    throw new ErroJatoba('Este arquivo não é a exportação do Jatobá (não é um JSON).');
  }
  if (!ehObjeto(dados) || dados.formato !== FORMATO_JATOBA) {
    throw new ErroJatoba('Este arquivo não é a exportação do Jatobá. Gere o arquivo com o script exportar-jatoba.sql.');
  }
  if (dados.versao !== 1) throw new ErroJatoba('Esta exportação do Jatobá é de uma versão que este app não conhece. Atualize o app.');
  if (typeof dados.exportadoEm !== 'string') throw new ErroJatoba('A exportação não diz quando foi feita.');
  const brutas = dados.tabelas;
  if (!ehObjeto(brutas)) throw new ErroJatoba('A exportação não tem as tabelas.');

  const tabelas = {} as Record<Tabela, Linha[]>;
  for (const t of TABELAS) {
    const linhas = brutas[t];
    if (!Array.isArray(linhas)) throw new ErroJatoba(`A exportação não tem a tabela ${t}.`);
    const colunas = new Set<string>(COLUNAS[t]);
    for (const linha of linhas) {
      if (!ehObjeto(linha)) throw new ErroJatoba(`Linha inválida em ${t}.`);
      for (const [coluna, valor] of Object.entries(linha)) {
        if (!colunas.has(coluna)) throw new ErroJatoba(`Coluna desconhecida na exportação: ${t}.${coluna}.`);
        if (!ehValor(valor)) throw new ErroJatoba(`Valor inválido em ${t}.${coluna}.`);
      }
    }
    tabelas[t] = linhas as Linha[];
  }
  const estranha = Object.keys(brutas).find((t) => !(t in COLUNAS));
  if (estranha !== undefined) throw new ErroJatoba(`Tabela desconhecida na exportação: ${estranha}.`);

  if (!Array.isArray(dados.conferencia)) throw new ErroJatoba('A exportação não tem os totais para conferir.');
  const conferencia = dados.conferencia.map((c) => {
    if (
      !ehObjeto(c) ||
      typeof c.mes !== 'string' ||
      !/^\d{4}-\d{2}-01$/.test(c.mes) ||
      typeof c.moeda !== 'string' ||
      !ehInteiro(c.receitas) ||
      !ehInteiro(c.despesas) ||
      !ehInteiro(c.lancamentos)
    ) {
      throw new ErroJatoba('Os totais para conferir estão num formato inválido.');
    }
    return { mes: c.mes, moeda: c.moeda, receitas: c.receitas, despesas: c.despesas, lancamentos: c.lancamentos };
  });

  return { exportadoEm: dados.exportadoEm, tabelas, conferencia };
}

/** Quanto já existe no banco do finance: se não estiver vazio, trazer do Jatobá apaga isso. */
export async function contarDadosDoFinance(banco: ExecutorDoSubprojeto): Promise<{ lancamentos: number; metas: number }> {
  const [l] = await banco.consultar<{ n: number }>('select count(*) as n from lancamentos');
  const [m] = await banco.consultar<{ n: number }>('select count(*) as n from metas');
  return { lancamentos: Number(l?.n ?? 0), metas: Number(m?.n ?? 0) };
}

/** O SQLite do Android 8 aceita até 999 parâmetros por comando. */
const MAX_PARAMETROS = 900;

async function inserir(tx: ExecutorDoSubprojeto, tabela: Tabela, colunas: readonly string[], linhas: readonly Linha[]) {
  const porVez = Math.max(1, Math.floor(MAX_PARAMETROS / colunas.length));
  const tupla = `(${colunas.map(() => '?').join(', ')})`;
  for (let i = 0; i < linhas.length; i += porVez) {
    const lote = linhas.slice(i, i + porVez);
    await tx.executar(
      `insert into ${tabela} (${colunas.join(', ')}) values ${lote.map(() => tupla).join(', ')}`,
      lote.flatMap((l) => colunas.map((c) => l[c] ?? null)),
    );
  }
}

async function totaisAqui(tx: ExecutorDoSubprojeto, mes: string, moeda: string): Promise<TotaisDoMes> {
  const r = await resumoDoMes(tx, mes, moeda);
  return { receitas: r.receitas, despesas: r.despesas, lancamentos: r.cobertura.reduce((s, c) => s + c.quantidade, 0) };
}

/**
 * Substitui o conteúdo do banco do finance pelo da exportação, numa transação só, e confere os
 * totais de cada mês. Se um não bater, lança ErroConferencia e nada muda.
 */
export async function trazerDoJatoba(banco: BancoDoSubprojeto, exportacao: ExportacaoDoJatoba): Promise<ResultadoDoJatoba> {
  const { tabelas } = exportacao;
  return banco.transacao(async (tx) => {
    for (const t of [...TABELAS].reverse()) await tx.executar(`delete from ${t}`);

    for (const t of TABELAS) {
      if (t === 'lancamentos') {
        const colunas = COLUNAS.lancamentos.filter((c) => !(REFERENCIAS_ENTRE_LANCAMENTOS as readonly string[]).includes(c));
        await inserir(tx, t, colunas, tabelas[t]);
        for (const l of tabelas[t]) {
          const refs = REFERENCIAS_ENTRE_LANCAMENTOS.filter((c) => l[c] != null);
          if (refs.length === 0) continue;
          await tx.executar(`update lancamentos set ${refs.map((c) => `${c} = ?`).join(', ')} where id = ?`, [
            ...refs.map((c) => l[c] ?? null),
            l.id ?? null,
          ]);
        }
      } else {
        await inserir(tx, t, COLUNAS[t], tabelas[t]);
      }
    }

    // Referências que não existem no próprio arquivo (o SQLite só recusaria com as chaves ligadas).
    const [quebradas] = await tx.consultar<{ n: number }>(
      `select (select count(*) from lancamentos l where l.conta_id not in (select id from contas)
                 or l.importacao_id not in (select id from importacoes)
                 or (l.categoria_id is not null and l.categoria_id not in (select id from categorias))
                 or (l.regra_id is not null and l.regra_id not in (select id from regras))
                 or (l.duplicado_de is not null and l.duplicado_de not in (select id from lancamentos))
                 or (l.suspeito_de is not null and l.suspeito_de not in (select id from lancamentos))
                 or (l.estorno_de is not null and l.estorno_de not in (select id from lancamentos)))
            + (select count(*) from importacoes i where i.conta_id not in (select id from contas))
            + (select count(*) from regras r where r.categoria_id not in (select id from categorias))
            + (select count(*) from movimentos_meta m where m.meta_id not in (select id from metas)
                 or (m.lancamento_id is not null and m.lancamento_id not in (select id from lancamentos))) as n`,
    );
    if (Number(quebradas?.n ?? 0) > 0)
      throw new ErroJatoba('A exportação tem linhas que apontam para outras que não vieram. Nada foi gravado.');

    const meses: MesConferido[] = [];
    for (const c of exportacao.conferencia) {
      const jatoba = { receitas: c.receitas, despesas: c.despesas, lancamentos: c.lancamentos };
      const aqui = await totaisAqui(tx, c.mes, c.moeda);
      const bate = aqui.receitas === jatoba.receitas && aqui.despesas === jatoba.despesas && aqui.lancamentos === jatoba.lancamentos;
      meses.push({ mes: c.mes, moeda: c.moeda, jatoba, aqui, bate });
    }
    // Um mês com lançamentos aqui que o Jatobá não listou também é diferença.
    const listados = new Set(exportacao.conferencia.map((c) => `${c.mes}|${c.moeda}`));
    const presentes = await tx.consultar<{ mes: string; moeda: string }>(
      `select distinct l.mes, c.moeda from lancamentos l join contas c on c.id = l.conta_id
       where l.duplicado_de is null order by l.mes, c.moeda`,
    );
    for (const p of presentes) {
      if (listados.has(`${p.mes}|${p.moeda}`)) continue;
      const aqui = await totaisAqui(tx, p.mes, p.moeda);
      meses.push({ mes: p.mes, moeda: p.moeda, jatoba: { receitas: 0, despesas: 0, lancamentos: 0 }, aqui, bate: false });
    }
    meses.sort((a, b) => a.mes.localeCompare(b.mes) || a.moeda.localeCompare(b.moeda));
    if (meses.some((m) => !m.bate)) throw new ErroConferencia(meses);

    return {
      contas: tabelas.contas.length,
      lancamentos: tabelas.lancamentos.length,
      metas: tabelas.metas.length,
      regras: tabelas.regras.filter((r) => r.origem === 'usuario').length,
      meses,
    };
  });
}
