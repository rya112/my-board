/**
 * Subprojetos (#18): finance (ex-Jatobá) e trip (ex-Partiu) dentro do app do My Board.
 *
 * Cada subprojeto vive no próprio pacote (`packages/finance`, `packages/trip`), com o próprio
 * banco e as próprias migrações. Ele não importa código de outro subprojeto nem do app: a
 * conversa é só por estas interfaces. Desenho em docs/subprojetos.md.
 */
import type { Esforco } from './index.ts';

export const IDS_SUBPROJETO = ['finance', 'trip'] as const;
export type IdSubprojeto = (typeof IDS_SUBPROJETO)[number];

/**
 * Quem pode ter espaços compartilhados com a família (#43). Finanças nunca: o que é de um
 * subprojeto que não compartilha não sai do aparelho por esse caminho.
 */
export const PODE_COMPARTILHAR: Readonly<Record<IdSubprojeto, boolean>> = { finance: false, trip: true };

/** O WorkManager do Android não roda tarefa periódica com intervalo menor. */
export const INTERVALO_MINIMO_SEGUNDO_PLANO = 15;
export const MAX_CARDS_POR_SUBPROJETO = 3;
export const MAX_SUGESTOES_POR_SUBPROJETO = 5;
/** Quantas sugestões aceitas ou dispensadas o app lembra (as mais antigas saem). */
export const MAX_SUGESTOES_VISTAS = 200;

export interface DescricaoSubprojeto {
  readonly id: IdSubprojeto;
  /** Nome na tela, ex.: "Finanças". */
  readonly nome: string;
  /** Uma frase sobre o que ele faz. */
  readonly resumo: string;
}

/** Um quadrinho na tela Hoje, ex.: "Metas do mês". */
export interface CardDoHoje {
  readonly id: string;
  readonly titulo: string;
  readonly linhas: readonly string[];
  /** Rota da aba do subprojeto (ex.: '#finance'), para tocar e abrir. */
  readonly rota?: string;
}

/**
 * Uma tarefa que o subprojeto propõe, ex.: "Revisar 12 lançamentos". Só vira tarefa quando a
 * pessoa confirma; depois disso (ou de dispensar), a mesma sugestão não aparece de novo. Por
 * isso o `id` muda com o período: 'fechar-mes:2026-12'.
 */
export interface TarefaSugerida {
  readonly id: string;
  readonly titulo: string;
  readonly esforco: Esforco;
  /** AAAA-MM-DD, ou null para sem prazo. */
  readonly prazo: string | null;
}

/** Trabalho periódico do subprojeto, ex.: a vigia de preços do trip (#20). */
export interface TarefaEmSegundoPlano {
  readonly id: string;
  readonly descricao: string;
  /** Pelo menos INTERVALO_MINIMO_SEGUNDO_PLANO; o Android pode atrasar mais. */
  readonly intervaloMinutos: number;
}

export type EstadoSaude = 'ok' | 'atencao' | 'erro';

export interface Saude {
  readonly estado: EstadoSaude;
  /** Frase curta para a tela, ex.: "Última vigia há 2 h." */
  readonly mensagem: string;
}

/** O que o app consulta num subprojeto ligado. */
export interface Subprojeto {
  cards(hoje: string): Promise<readonly CardDoHoje[]>;
  tarefasSugeridas(hoje: string): Promise<readonly TarefaSugerida[]>;
  readonly tarefasEmSegundoPlano: readonly TarefaEmSegundoPlano[];
  saude(): Promise<Saude>;
}

export type ValorDoBanco = string | number | null;

export interface ExecutorDoSubprojeto {
  /** INSERT/UPDATE/DELETE; devolve quantas linhas mudaram. */
  executar(sql: string, params?: readonly ValorDoBanco[]): Promise<number>;
  consultar<T>(sql: string, params?: readonly ValorDoBanco[]): Promise<T[]>;
}

/** O banco do subprojeto, só dele. O app entrega um SQLite já migrado. */
export interface BancoDoSubprojeto extends ExecutorDoSubprojeto {
  /** Roda `fn` numa transação. Qualquer erro desfaz tudo e é relançado. */
  transacao<T>(fn: (tx: ExecutorDoSubprojeto) => Promise<T>): Promise<T>;
}

export type ConversoesDeBackup = Readonly<
  Record<number, (tabelas: Readonly<Record<string, readonly unknown[]>>) => Record<string, readonly unknown[]>>
>;

/** O pacote de um subprojeto, como o app o registra. */
export interface ModuloSubprojeto {
  readonly descricao: DescricaoSubprojeto;
  /** Migrações do banco do subprojeto, na mesma regra do banco principal: só se acrescenta no fim. */
  readonly migracoes: readonly string[];
  /** Tabelas que vão no bloco dele no backup, na ordem de inserção. */
  readonly tabelasBackup: readonly string[];
  /** Como converter um bloco de backup da versão N do banco para a N+1 (como no banco principal). */
  readonly conversoes?: ConversoesDeBackup;
  criar(banco: BancoDoSubprojeto): Subprojeto;
}

/** O que o app guarda nas configurações (chave 'subprojetos'). */
export interface ConfigSubprojetos {
  readonly ligados: readonly IdSubprojeto[];
  /** Ids (`subprojeto:sugestao`) já aceitos ou dispensados. */
  readonly vistas: readonly string[];
}

export const SUBPROJETOS_PADRAO: ConfigSubprojetos = { ligados: [], vistas: [] };

const ehId = (x: unknown): x is IdSubprojeto => typeof x === 'string' && (IDS_SUBPROJETO as readonly string[]).includes(x);

export function lerConfigSubprojetos(valor: unknown): ConfigSubprojetos {
  if (typeof valor !== 'object' || valor === null) return SUBPROJETOS_PADRAO;
  const v = valor as Record<string, unknown>;
  const ligados = Array.isArray(v.ligados) ? [...new Set(v.ligados.filter(ehId))] : [];
  const vistas = Array.isArray(v.vistas) ? v.vistas.filter((x): x is string => typeof x === 'string').slice(-MAX_SUGESTOES_VISTAS) : [];
  return { ligados, vistas };
}

export function ligarSubprojeto(config: ConfigSubprojetos, id: IdSubprojeto, ligado: boolean): ConfigSubprojetos {
  const sem = config.ligados.filter((x) => x !== id);
  return { ...config, ligados: ligado ? [...sem, id] : sem };
}

/** Id de uma sugestão, único entre os subprojetos. */
export const idDaSugestao = (subprojeto: IdSubprojeto, sugestao: Pick<TarefaSugerida, 'id'>) => `${subprojeto}:${sugestao.id}`;

export function marcarVista(config: ConfigSubprojetos, id: string): ConfigSubprojetos {
  if (config.vistas.includes(id)) return config;
  return { ...config, vistas: [...config.vistas, id].slice(-MAX_SUGESTOES_VISTAS) };
}

/** As sugestões que ainda não foram aceitas nem dispensadas, até o limite por subprojeto. */
export function sugestoesPendentes(
  subprojeto: IdSubprojeto,
  sugestoes: readonly TarefaSugerida[],
  config: ConfigSubprojetos,
): TarefaSugerida[] {
  const vistas = new Set(config.vistas);
  const unicas = new Map<string, TarefaSugerida>();
  for (const s of sugestoes) {
    const id = idDaSugestao(subprojeto, s);
    if (!vistas.has(id) && !unicas.has(id) && s.titulo.trim().length > 0) unicas.set(id, s);
  }
  return [...unicas.values()].slice(0, MAX_SUGESTOES_POR_SUBPROJETO);
}

const NOME_TABELA = /^[a-z][a-z0-9_]*$/;

/**
 * Os problemas de um módulo, para o app recusar o registro (vazio = pode registrar). Pega
 * erros de quem escreve um subprojeto, não de quem usa o app.
 */
export function problemasDoModulo(m: ModuloSubprojeto, tarefas?: readonly TarefaEmSegundoPlano[]): string[] {
  const problemas: string[] = [];
  const { id, nome, resumo } = m.descricao;
  if (!ehId(id)) problemas.push(`id desconhecido: ${String(id)}`);
  if (nome.trim().length === 0) problemas.push('nome vazio');
  if (resumo.trim().length === 0) problemas.push('resumo vazio');
  if (m.migracoes.length === 0) problemas.push('sem migrações');
  for (const t of m.tabelasBackup) if (!NOME_TABELA.test(t)) problemas.push(`nome de tabela inválido: ${t}`);
  if (new Set(m.tabelasBackup).size !== m.tabelasBackup.length) problemas.push('tabela repetida no backup');
  for (const t of tarefas ?? []) {
    if (!Number.isInteger(t.intervaloMinutos) || t.intervaloMinutos < INTERVALO_MINIMO_SEGUNDO_PLANO) {
      problemas.push(`intervalo menor que ${INTERVALO_MINIMO_SEGUNDO_PLANO} min: ${t.id}`);
    }
  }
  return problemas;
}
