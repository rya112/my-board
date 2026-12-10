/**
 * Motor de XP (#14): quanto vale concluir uma tarefa. Puro: quem grava o livro-razão
 * (`xp_lancamentos`) é o app. Cada mecânica pode ser desligada, e nada tira pontos por atraso:
 * o único lançamento negativo é o estorno de uma conclusão desfeita (e, mais tarde, o resgate
 * de uma recompensa que a pessoa escolher).
 */
import type { Esforco } from './index.ts';

export interface FocoXp {
  /** A etiqueta da frente em foco, sem o "#" e já normalizada ("conteudo"). */
  readonly etiqueta: string;
  /** Bônus em porcentagem sobre o XP do esforço (50 = +50%). */
  readonly bonus: number;
}

export interface ConfigXp {
  readonly ligado: boolean;
  readonly pontos: Readonly<Record<Esforco, number>>;
  /** Bônus para as tarefas com a etiqueta da frente em foco; `null` = sem bônus. */
  readonly foco: FocoXp | null;
  /** XP máximo por dia; `null` = sem teto. */
  readonly tetoDiario: number | null;
  /** Concluída menos de N minutos depois de criada não rende XP; `null` = sem a regra. */
  readonly antiFarmMinutos: number | null;
}

export const XP_PADRAO: ConfigXp = {
  ligado: true,
  pontos: { P: 5, M: 10, G: 20 },
  foco: null,
  tetoDiario: 200,
  antiFarmMinutos: 5,
};

export const XP_MAX_POR_TAREFA = 1000;
export const BONUS_MAX = 300;
export const TETO_MAX = 10_000;
export const ANTI_FARM_MAX = 24 * 60;

const inteiroEntre = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/**
 * "#Conteúdo" → "conteudo": sem "#", minúsculas e sem acento, para "#conteudo" e "#Conteúdo"
 * serem a mesma frente. `null` se não sobrar uma etiqueta.
 */
export function normalizarEtiqueta(texto: string): string | null {
  const t = texto.trim().replace(/^#/, '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return /^[\p{L}\p{N}_-]+$/u.test(t) ? t : null;
}

/** As etiquetas (#frente) de um título, normalizadas. */
export function etiquetasDoTitulo(titulo: string): string[] {
  const achadas = [...titulo.matchAll(/(?<![\p{L}\p{N}_])#([\p{L}\p{N}_-]+)/gu)].map((m) => normalizarEtiqueta(m[1] ?? ''));
  return [...new Set(achadas.filter((e): e is string => e !== null))];
}

/** O motivo, para a tela, de a configuração não valer; `null` se vale. */
export function validarConfigXp(c: ConfigXp): string | null {
  for (const e of ['P', 'M', 'G'] as const) {
    if (!inteiroEntre(c.pontos[e], 0, XP_MAX_POR_TAREFA)) return `O XP de cada esforço vai de 0 a ${XP_MAX_POR_TAREFA}.`;
  }
  if (c.foco) {
    if (normalizarEtiqueta(c.foco.etiqueta) !== c.foco.etiqueta)
      return 'A etiqueta da frente em foco só pode ter letras, números, “-” e “_” (ex.: #conteudo).';
    if (!inteiroEntre(c.foco.bonus, 1, BONUS_MAX)) return `O bônus da frente em foco vai de 1% a ${BONUS_MAX}%.`;
  }
  if (c.tetoDiario !== null && !inteiroEntre(c.tetoDiario, 1, TETO_MAX)) return `O teto diário vai de 1 a ${TETO_MAX} XP.`;
  if (c.antiFarmMinutos !== null && !inteiroEntre(c.antiFarmMinutos, 1, ANTI_FARM_MAX)) {
    return 'O tempo mínimo entre criar e concluir vai de 1 minuto a 24 horas.';
  }
  return null;
}

/** Um limite opcional: `null` desliga; fora da faixa, o padrão. */
function opcional(v: unknown, min: number, max: number, padrao: number | null): number | null {
  if (v === null) return null;
  return inteiroEntre(v, min, max) ? v : padrao;
}

/** Do banco ou de um backup: cada campo que não valer volta ao padrão. */
export function lerConfigXp(valor: unknown): ConfigXp {
  if (typeof valor !== 'object' || valor === null) return XP_PADRAO;
  const v = valor as Record<string, unknown>;
  const p = (typeof v.pontos === 'object' && v.pontos !== null ? v.pontos : {}) as Record<string, unknown>;
  const pontos = (e: Esforco) => (inteiroEntre(p[e], 0, XP_MAX_POR_TAREFA) ? (p[e] as number) : XP_PADRAO.pontos[e]);
  const f = (typeof v.foco === 'object' && v.foco !== null ? v.foco : {}) as Record<string, unknown>;
  const foco =
    typeof f.etiqueta === 'string' && normalizarEtiqueta(f.etiqueta) === f.etiqueta && inteiroEntre(f.bonus, 1, BONUS_MAX)
      ? { etiqueta: f.etiqueta, bonus: f.bonus }
      : null;
  return {
    ligado: typeof v.ligado === 'boolean' ? v.ligado : XP_PADRAO.ligado,
    pontos: { P: pontos('P'), M: pontos('M'), G: pontos('G') },
    foco,
    tetoDiario: opcional(v.tetoDiario, 1, TETO_MAX, XP_PADRAO.tetoDiario),
    antiFarmMinutos: opcional(v.antiFarmMinutos, 1, ANTI_FARM_MAX, XP_PADRAO.antiFarmMinutos),
  };
}

/** Por que a conclusão rendeu menos que o normal. */
export type RegraXp = 'anti-farm' | 'teto';

export interface XpDaConclusao {
  readonly pontos: number;
  /** Quanto veio do bônus da frente em foco (já dentro de `pontos`, antes do teto). */
  readonly bonus: number;
  /** A regra que zerou ou cortou o XP; `null` se rendeu tudo. */
  readonly regra: RegraXp | null;
}

/**
 * O XP de uma conclusão; `null` com o XP desligado (aí nada vai para o livro-razão).
 * `jaNoDia`: o saldo do dia até agora, para o teto.
 */
export function calcularXp({
  config,
  esforco,
  titulo,
  criadaEm,
  concluidaEm,
  jaNoDia,
}: {
  config: ConfigXp;
  esforco: Esforco;
  titulo: string;
  /** Instantes ISO 8601. */
  criadaEm: string;
  concluidaEm: string;
  jaNoDia: number;
}): XpDaConclusao | null {
  if (!config.ligado) return null;
  if (config.antiFarmMinutos !== null && Date.parse(concluidaEm) - Date.parse(criadaEm) < config.antiFarmMinutos * 60_000) {
    return { pontos: 0, bonus: 0, regra: 'anti-farm' };
  }
  const base = config.pontos[esforco];
  const bonus = config.foco && etiquetasDoTitulo(titulo).includes(config.foco.etiqueta) ? Math.round((base * config.foco.bonus) / 100) : 0;
  const cheio = base + bonus;
  if (config.tetoDiario === null) return { pontos: cheio, bonus, regra: null };
  const sobra = Math.max(0, config.tetoDiario - jaNoDia);
  return cheio > sobra ? { pontos: sobra, bonus, regra: 'teto' } : { pontos: cheio, bonus, regra: null };
}

/** "+15 XP", "+15 XP (frente em foco)", "sem XP: concluída logo depois de criada", "+5 XP (teto do dia)". */
export function descreverXp(xp: XpDaConclusao): string {
  if (xp.regra === 'anti-farm') return 'sem XP: concluída logo depois de criada';
  if (xp.regra === 'teto') return xp.pontos === 0 ? 'sem XP: teto do dia alcançado' : `+${xp.pontos} XP (teto do dia)`;
  return `+${xp.pontos} XP${xp.bonus > 0 ? ' (frente em foco)' : ''}`;
}
