/**
 * Telas de progresso (#16): nível, mapas de calor, a árvore das semanas cumpridas e a loja de
 * recompensas. Puro: o app lê o livro-razão e as semanas e grava os resgates.
 */
import { somarDias } from './datas.ts';
import { inicioDaSemana, type SemanaFechada } from './semana.ts';

// ---------------------------------------------------------------------------------------------
// Nível

/** XP para ir do nível n ao n+1: 100 × n (nível 2 com 100 XP, nível 3 com 300, nível 4 com 600…). */
export const XP_POR_NIVEL = 100;

export interface Nivel {
  readonly nivel: number;
  /** XP ganho dentro do nível atual. */
  readonly noNivel: number;
  /** XP que o nível atual pede até o próximo. */
  readonly doNivel: number;
}

/**
 * O nível pelo XP **ganho** (conclusões menos estornos). Resgatar uma recompensa gasta o saldo,
 * mas não tira nível: o nível conta o que você fez.
 */
export function nivelDoXp(ganho: number): Nivel {
  let nivel = 1;
  let resto = Math.max(0, Math.floor(ganho));
  while (resto >= XP_POR_NIVEL * nivel) {
    resto -= XP_POR_NIVEL * nivel;
    nivel++;
  }
  return { nivel, noNivel: resto, doNivel: XP_POR_NIVEL * nivel };
}

// ---------------------------------------------------------------------------------------------
// Mapas de calor

/** Quantas semanas o mapa dos dias mostra. */
export const SEMANAS_NO_MAPA = 12;

export interface CelulaDoMapa {
  readonly dia: string;
  readonly quantidade: number;
  /** 0 (nada) a 4 (6 ou mais). */
  readonly intensidade: 0 | 1 | 2 | 3 | 4;
  /** Depois de hoje: fica vazio. */
  readonly futuro: boolean;
}

/** 0 · 1 · 2–3 · 4–5 · 6+: faixas fixas, para a cor de um dia não depender dos outros. */
export function intensidade(quantidade: number): CelulaDoMapa['intensidade'] {
  if (quantidade <= 0) return 0;
  if (quantidade === 1) return 1;
  if (quantidade <= 3) return 2;
  if (quantidade <= 5) return 3;
  return 4;
}

/**
 * O mapa dos dias: `semanas` colunas (de segunda a domingo), a última é a desta semana.
 * `dias`: o dia de cada conclusão que vale (uma entrada por conclusão).
 */
export function mapaDosDias(dias: readonly string[], hoje: string, semanas = SEMANAS_NO_MAPA): CelulaDoMapa[][] {
  const conta = new Map<string, number>();
  for (const d of dias) conta.set(d, (conta.get(d) ?? 0) + 1);
  const primeira = somarDias(inicioDaSemana(hoje), -7 * (semanas - 1));
  return Array.from({ length: semanas }, (_, s) =>
    Array.from({ length: 7 }, (_, d) => {
      const dia = somarDias(primeira, 7 * s + d);
      const futuro = dia > hoje;
      const quantidade = futuro ? 0 : (conta.get(dia) ?? 0);
      return { dia, quantidade, intensidade: intensidade(quantidade), futuro };
    }),
  );
}

/** O primeiro dia do mapa dos dias (para pedir as conclusões do período). */
export const inicioDoMapa = (hoje: string, semanas = SEMANAS_NO_MAPA) => somarDias(inicioDaSemana(hoje), -7 * (semanas - 1));

export type EstadoNoMapa = SemanaFechada['estado'] | 'em-andamento' | 'sem-registro';

export interface SemanaNoMapa {
  readonly inicio: string;
  readonly estado: EstadoNoMapa;
}

/**
 * O mapa das semanas: as últimas `quantas`, até a atual. Semana sem registro (antes de ligar a
 * semana, ou ainda não fechada) aparece vazia.
 */
export function mapaDasSemanas(
  fechadas: readonly SemanaFechada[],
  atual: { inicio: string; estado: EstadoNoMapa },
  quantas = 26,
): SemanaNoMapa[] {
  const porInicio = new Map(fechadas.map((s) => [s.inicio, s.estado] as const));
  return Array.from({ length: quantas }, (_, i) => {
    const inicio = somarDias(atual.inicio, -7 * (quantas - 1 - i));
    if (inicio === atual.inicio) return atual;
    return { inicio, estado: porInicio.get(inicio) ?? 'sem-registro' };
  });
}

// ---------------------------------------------------------------------------------------------
// A árvore das semanas cumpridas

export interface EstagioDaArvore {
  /** 0 (semente) a 5 (árvore com frutos). */
  readonly estagio: number;
  readonly nome: string;
  /** Semanas cumpridas que faltam para o próximo estágio; `null` no último. */
  readonly faltam: number | null;
}

/** Cumpridas a partir das quais cada estágio começa. */
const ESTAGIOS: readonly { desde: number; nome: string }[] = [
  { desde: 0, nome: 'semente' },
  { desde: 1, nome: 'broto' },
  { desde: 3, nome: 'muda' },
  { desde: 6, nome: 'arvoreta' },
  { desde: 12, nome: 'árvore' },
  { desde: 24, nome: 'árvore com frutos' },
];

/**
 * O estágio pelo total de semanas cumpridas (não pela sequência): a árvore só cresce. Semana
 * não cumprida quebra a sequência, mas não corta a árvore.
 */
export function estagioDaArvore(cumpridas: number): EstagioDaArvore {
  let estagio = 0;
  for (let i = 0; i < ESTAGIOS.length; i++) if (cumpridas >= (ESTAGIOS[i]?.desde ?? 0)) estagio = i;
  const proximo = ESTAGIOS[estagio + 1];
  return { estagio, nome: ESTAGIOS[estagio]?.nome ?? 'semente', faltam: proximo ? proximo.desde - cumpridas : null };
}

// ---------------------------------------------------------------------------------------------
// Loja de recompensas

export interface Recompensa {
  /** Fixo: o histórico de resgates guarda o nome, não o id, então renomear não muda o passado. */
  readonly id: string;
  readonly nome: string;
  /** Custo em XP. */
  readonly custo: number;
}

export const MAX_RECOMPENSAS = 30;
export const CUSTO_MAX = 1_000_000;
export const NOME_RECOMPENSA_MAX = 60;

export const RECOMPENSAS_PADRAO: readonly Recompensa[] = [];

/** O motivo, para a tela, de a lista não valer; `null` se vale. */
export function validarRecompensas(lista: readonly Recompensa[]): string | null {
  if (lista.length > MAX_RECOMPENSAS) return `No máximo ${MAX_RECOMPENSAS} recompensas.`;
  const ids = new Set<string>();
  for (const r of lista) {
    const nome = r.nome.trim();
    if (nome === '') return 'Cada recompensa precisa de um nome.';
    if (nome.length > NOME_RECOMPENSA_MAX) return `O nome de uma recompensa tem até ${NOME_RECOMPENSA_MAX} letras.`;
    if (!Number.isInteger(r.custo) || r.custo < 1 || r.custo > CUSTO_MAX)
      return `O custo de “${nome}” vai de 1 a ${CUSTO_MAX.toLocaleString('pt-BR')} XP.`;
    if (r.id === '' || ids.has(r.id)) return 'Recompensas repetidas.';
    ids.add(r.id);
  }
  return null;
}

/** Do banco ou de um backup: o que não valer fica de fora. */
export function lerRecompensas(valor: unknown): Recompensa[] {
  if (!Array.isArray(valor)) return [...RECOMPENSAS_PADRAO];
  const lista: Recompensa[] = [];
  for (const v of valor as unknown[]) {
    if (typeof v !== 'object' || v === null) continue;
    const { id, nome, custo } = v as Record<string, unknown>;
    if (typeof id !== 'string' || typeof nome !== 'string' || typeof custo !== 'number') continue;
    const r = { id, nome: nome.trim(), custo };
    if (validarRecompensas([...lista, r]) === null) lista.push(r);
  }
  return lista;
}

/** Por que não dá para resgatar; `null` se dá. Nunca deixa o saldo negativo. */
export function motivoParaNaoResgatar(saldo: number, custo: number): string | null {
  if (saldo >= custo) return null;
  return `Faltam ${custo - saldo} XP.`;
}

export interface Resgate {
  readonly id: string;
  readonly dia: string;
  readonly nome: string;
  readonly custo: number;
}
