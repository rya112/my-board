/**
 * Missões semanais (#17): metas da frente em foco que a pessoa marca à mão ("Peça da semana
 * publicada"), com XP extra e prazo de uma semana (segunda a domingo). O quadro de conteúdo
 * continua fora do app: o My Board só marca a missão. Puro: o app grava no livro-razão do XP.
 */
import { type ConfigXp, XP_MAX_POR_TAREFA } from './xp.ts';

export interface Missao {
  /** Fixo: liga as marcações da semana à missão, mesmo se o nome mudar. */
  readonly id: string;
  readonly nome: string;
  /** XP extra ao marcar. */
  readonly xp: number;
}

export const MAX_MISSOES = 10;
export const NOME_MISSAO_MAX = 60;

export const MISSOES_PADRAO: readonly Missao[] = [
  { id: 'peca', nome: 'Peça da semana publicada', xp: 50 },
  { id: 'metricas', nome: 'Métricas de domingo registradas', xp: 30 },
  { id: 'pos', nome: 'Pós 5/5', xp: 50 },
];

/** O motivo, para a tela, de a lista não valer; `null` se vale. */
export function validarMissoes(lista: readonly Missao[]): string | null {
  if (lista.length > MAX_MISSOES) return `No máximo ${MAX_MISSOES} missões.`;
  const ids = new Set<string>();
  for (const m of lista) {
    const nome = m.nome.trim();
    if (nome === '') return 'Cada missão precisa de um nome.';
    if (nome.length > NOME_MISSAO_MAX) return `O nome de uma missão tem até ${NOME_MISSAO_MAX} letras.`;
    if (!Number.isInteger(m.xp) || m.xp < 0 || m.xp > XP_MAX_POR_TAREFA) return `O XP de “${nome}” vai de 0 a ${XP_MAX_POR_TAREFA}.`;
    if (m.id === '' || ids.has(m.id)) return 'Missões repetidas.';
    ids.add(m.id);
  }
  return null;
}

/** Do banco ou de um backup: sem nada gravado, as missões padrão; o que não valer fica de fora. */
export function lerMissoes(valor: unknown): Missao[] {
  if (!Array.isArray(valor)) return [...MISSOES_PADRAO];
  const lista: Missao[] = [];
  for (const v of valor as unknown[]) {
    if (typeof v !== 'object' || v === null) continue;
    const { id, nome, xp } = v as Record<string, unknown>;
    if (typeof id !== 'string' || typeof nome !== 'string' || typeof xp !== 'number') continue;
    const m = { id, nome: nome.trim(), xp };
    if (validarMissoes([...lista, m]) === null) lista.push(m);
  }
  return lista;
}

/** O XP de marcar a missão: com o XP desligado, a marcação fica registrada, mas rende 0. */
export const xpDaMissao = (config: ConfigXp, missao: Missao): number => (config.ligado ? missao.xp : 0);

/** "2 de 3 missões da semana". */
export function descreverMissoes(feitas: number, total: number): string {
  if (total === 0) return 'Nenhuma missão definida.';
  if (feitas === total) return `Todas as ${total} missões da semana feitas! 🎯`;
  return `${feitas} de ${total} ${total === 1 ? 'missão' : 'missões'} da semana.`;
}
