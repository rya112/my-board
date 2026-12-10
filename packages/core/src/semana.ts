/**
 * Semana cumprida (#15): a sequência é semanal, não diária, porque descanso faz parte do
 * plano. Puro: o que conta como semana cumprida, quais dias ficam congelados e o tamanho da
 * sequência. Quem lê as conclusões, grava as semanas fechadas e agenda o aviso é o app.
 *
 * - O critério é uma lista de metas por frente (a `#etiqueta` no título, como no XP): "#estudo
 *   em 4 dias úteis", "#peca em 1 dia". Conta dias diferentes com pelo menos uma tarefa da
 *   frente concluída.
 * - Dias congelados: férias (dos avisos ou um evento "Férias" na agenda), pausa manual e os
 *   dias antes de ligar a semana. Uma semana com dia congelado que não cumpriu o critério fica
 *   congelada: não conta nem quebra a sequência. Se cumpriu, conta.
 * - A semana vai de segunda a domingo.
 */
import { type AvisoPlanejado, emFerias, type Ferias, ID_AVISO_SEMANA } from './avisos.ts';
import { dataValida, horaValida } from './captura.ts';
import { somarDias } from './datas.ts';
import { etiquetasDoTitulo, normalizarEtiqueta } from './xp.ts';

/** Que dias da semana contam para a meta. */
export type DiasDaMeta = 'uteis' | 'todos';

export interface MetaSemana {
  /** Sem "#", normalizada ("estudo"). */
  readonly etiqueta: string;
  /** Em quantos dias diferentes a frente precisa de uma tarefa concluída. */
  readonly vezes: number;
  readonly dias: DiasDaMeta;
}

/** Um período de pausa manual, inclusive nas duas pontas; `ate` nulo: pausada agora. */
export interface PausaSemana {
  readonly de: string;
  readonly ate: string | null;
}

export interface ConfigSemana {
  readonly ligada: boolean;
  readonly metas: readonly MetaSemana[];
  /** "HH:MM" do aviso de domingo com o resultado; `null` = sem aviso. */
  readonly aviso: string | null;
  readonly pausas: readonly PausaSemana[];
  /** O dia em que a semana foi ligada: antes dele, nada conta nem quebra. */
  readonly desde: string | null;
}

export const SEMANA_PADRAO: ConfigSemana = {
  ligada: false,
  metas: [
    { etiqueta: 'estudo', vezes: 4, dias: 'uteis' },
    { etiqueta: 'peca', vezes: 1, dias: 'todos' },
  ],
  aviso: '19:00',
  pausas: [],
  desde: null,
};

export const MAX_METAS = 10;
/** Pausas guardadas: as mais antigas saem (as semanas delas já ficaram fechadas). */
export const MAX_PAUSAS = 50;
/** Quantas semanas para trás o app fecha de uma vez, depois de muito tempo sem abrir. */
export const MAX_SEMANAS_PARA_FECHAR = 104;

export const maxVezes = (dias: DiasDaMeta) => (dias === 'uteis' ? 5 : 7);

/** 0 = segunda … 6 = domingo. */
export function diaDaSemana(dia: string): number {
  const [a, m, d] = dia.split('-').map(Number);
  return (new Date(Date.UTC(a ?? 0, (m ?? 1) - 1, d ?? 1)).getUTCDay() + 6) % 7;
}

/** A segunda-feira da semana de `dia`. */
export function inicioDaSemana(dia: string): string {
  return somarDias(dia, -diaDaSemana(dia));
}

export const ehDiaUtil = (dia: string) => diaDaSemana(dia) < 5;

/** O motivo, para a tela, de a configuração não valer; `null` se vale. */
export function validarConfigSemana(c: ConfigSemana): string | null {
  if (c.ligada && c.metas.length === 0) return 'Ponha pelo menos uma meta na semana.';
  if (c.metas.length > MAX_METAS) return `A semana tem no máximo ${MAX_METAS} metas.`;
  const vistas = new Set<string>();
  for (const m of c.metas) {
    if (normalizarEtiqueta(m.etiqueta) !== m.etiqueta) return 'A etiqueta de cada meta é uma palavra só, como #estudo.';
    if (vistas.has(m.etiqueta)) return `A etiqueta #${m.etiqueta} aparece em duas metas.`;
    vistas.add(m.etiqueta);
    if (m.dias !== 'uteis' && m.dias !== 'todos') return 'Escolha se a meta conta só os dias úteis ou todos.';
    const max = maxVezes(m.dias);
    if (!Number.isInteger(m.vezes) || m.vezes < 1 || m.vezes > max) {
      return `A meta #${m.etiqueta} vai de 1 a ${max} ${m.dias === 'uteis' ? 'dias úteis' : 'dias'}.`;
    }
  }
  if (c.aviso !== null && !horaValida(c.aviso)) return 'Horário do aviso de domingo inválido.';
  return null;
}

function lerMeta(v: unknown): MetaSemana | null {
  if (typeof v !== 'object' || v === null) return null;
  const m = v as Record<string, unknown>;
  const etiqueta = typeof m.etiqueta === 'string' ? normalizarEtiqueta(m.etiqueta) : null;
  const dias = m.dias === 'uteis' || m.dias === 'todos' ? m.dias : null;
  if (!etiqueta || !dias || !Number.isInteger(m.vezes)) return null;
  const vezes = m.vezes as number;
  return vezes >= 1 && vezes <= maxVezes(dias) ? { etiqueta, vezes, dias } : null;
}

function lerPausa(v: unknown): PausaSemana | null {
  if (typeof v !== 'object' || v === null) return null;
  const p = v as Record<string, unknown>;
  if (typeof p.de !== 'string' || !dataValida(p.de)) return null;
  if (p.ate === null) return { de: p.de, ate: null };
  return typeof p.ate === 'string' && dataValida(p.ate) && p.ate >= p.de ? { de: p.de, ate: p.ate } : null;
}

/** Lê o que estava gravado; o que não fizer sentido volta ao padrão, campo a campo. */
export function lerConfigSemana(valor: unknown): ConfigSemana {
  if (typeof valor !== 'object' || valor === null) return SEMANA_PADRAO;
  const v = valor as Record<string, unknown>;
  const metas = Array.isArray(v.metas) ? v.metas.map(lerMeta).filter((m): m is MetaSemana => m !== null) : SEMANA_PADRAO.metas;
  const unicas = metas.filter((m, i) => metas.findIndex((x) => x.etiqueta === m.etiqueta) === i).slice(0, MAX_METAS);
  const aviso = v.aviso === null ? null : typeof v.aviso === 'string' && horaValida(v.aviso) ? v.aviso : SEMANA_PADRAO.aviso;
  const pausas = Array.isArray(v.pausas) ? v.pausas.map(lerPausa).filter((p): p is PausaSemana => p !== null) : [];
  const desde = typeof v.desde === 'string' && dataValida(v.desde) ? v.desde : null;
  return { ligada: v.ligada === true && unicas.length > 0, metas: unicas, aviso, pausas: pausas.slice(-MAX_PAUSAS), desde };
}

export const pausada = (c: ConfigSemana) => c.pausas.at(-1)?.ate === null;

export function emPausa(dia: string, pausas: readonly PausaSemana[]): boolean {
  return pausas.some((p) => p.de <= dia && (p.ate === null || dia <= p.ate));
}

/**
 * Pausa ou retoma hoje. Pausar marca de hoje em diante; retomar fecha a pausa em hoje
 * (o dia de hoje continua congelado).
 */
export function alternarPausa(c: ConfigSemana, hoje: string): ConfigSemana {
  if (pausada(c)) return { ...c, pausas: c.pausas.map((p, i) => (i === c.pausas.length - 1 ? { de: p.de, ate: hoje } : p)) };
  return { ...c, pausas: [...c.pausas, { de: hoje, ate: null }].slice(-MAX_PAUSAS) };
}

/**
 * Salvar a configuração: ligar marca o começo da contagem (desligar e ligar de novo é como uma
 * pausa no meio: as semanas desligadas não contam nem quebram). O começo é do app: o que vier
 * da tela no `desde` não vale.
 */
export function aoSalvarSemana(antes: ConfigSemana, depois: ConfigSemana, hoje: string): ConfigSemana {
  return { ...depois, desde: depois.ligada && !antes.ligada ? hoje : antes.desde };
}

/** Uma conclusão efetiva (não desfeita) no dia, com o título atual da tarefa. */
export interface ConclusaoDoDia {
  readonly dia: string;
  readonly titulo: string;
}

export type EstadoSemana = 'cumprida' | 'nao-cumprida' | 'congelada' | 'em-andamento';

export interface ResultadoMeta {
  readonly etiqueta: string;
  readonly vezes: number;
  readonly dias: DiasDaMeta;
  /** Dias diferentes com a frente concluída (na semana em andamento, até agora). */
  readonly feitos: number;
}

export interface AvaliacaoSemana {
  /** A segunda-feira. */
  readonly inicio: string;
  readonly estado: EstadoSemana;
  readonly metas: readonly ResultadoMeta[];
  /** Dias congelados na semana (férias, pausa, antes de ligar). */
  readonly congelados: number;
}

export interface EntradaSemana {
  readonly config: ConfigSemana;
  /** Qualquer dia da semana; a avaliação é da semana inteira. */
  readonly inicio: string;
  readonly hoje: string;
  readonly conclusoes: readonly ConclusaoDoDia[];
  /** Férias (avisos ou agenda) nesse dia. A pausa e o `desde` a função já olha. */
  readonly ferias: (dia: string) => boolean;
}

/** Os dias da semana que começa em `inicio`. */
export const diasDaSemana = (inicio: string) => Array.from({ length: 7 }, (_, i) => somarDias(inicio, i));

export function avaliarSemana({ config, inicio: qualquer, hoje, conclusoes, ferias }: EntradaSemana): AvaliacaoSemana {
  const inicio = inicioDaSemana(qualquer);
  const dias = diasDaSemana(inicio);
  const fim = dias[6] as string;
  const congelado = (d: string) => (config.desde !== null && d < config.desde) || emPausa(d, config.pausas) || ferias(d);
  const congelados = dias.filter(congelado).length;
  const doPeriodo = conclusoes.filter((c) => c.dia >= inicio && c.dia <= fim);
  const metas = config.metas.map((m) => {
    const comFrente = new Set(
      doPeriodo
        .filter((c) => (m.dias === 'todos' || ehDiaUtil(c.dia)) && etiquetasDoTitulo(c.titulo).includes(m.etiqueta))
        .map((c) => c.dia),
    );
    return { etiqueta: m.etiqueta, vezes: m.vezes, dias: m.dias, feitos: comFrente.size };
  });
  const cumpriu = metas.length > 0 && metas.every((m) => m.feitos >= m.vezes);
  const estado: EstadoSemana = cumpriu ? 'cumprida' : hoje <= fim ? 'em-andamento' : congelados > 0 ? 'congelada' : 'nao-cumprida';
  return { inicio, estado, metas, congelados };
}

/** Uma semana já fechada, como fica gravada. */
export interface SemanaFechada {
  readonly inicio: string;
  readonly estado: Exclude<EstadoSemana, 'em-andamento'>;
  readonly metas: readonly ResultadoMeta[];
}

/**
 * Semanas cumpridas seguidas, da mais recente para trás. Congeladas e semanas sem registro
 * (desligada) não contam nem quebram; uma não cumprida para a contagem. A semana em andamento
 * entra se já foi cumprida.
 */
export function sequencia(fechadas: readonly SemanaFechada[], atual?: AvaliacaoSemana | null): number {
  let n = atual?.estado === 'cumprida' ? 1 : 0;
  for (const s of [...fechadas].sort((a, b) => b.inicio.localeCompare(a.inicio))) {
    if (s.estado === 'nao-cumprida') break;
    if (s.estado === 'cumprida') n++;
  }
  return n;
}

/**
 * As semanas que já terminaram e ainda não foram fechadas, da mais antiga para a mais nova:
 * depois da última fechada e a partir da semana em que a contagem começou.
 */
export function semanasParaFechar(config: ConfigSemana, ultimaFechada: string | null, hoje: string): string[] {
  if (!config.ligada || config.desde === null) return [];
  const atual = inicioDaSemana(hoje);
  let inicio = inicioDaSemana(config.desde);
  if (ultimaFechada !== null && ultimaFechada >= inicio) inicio = somarDias(ultimaFechada, 7);
  const limite = somarDias(atual, -7 * MAX_SEMANAS_PARA_FECHAR);
  if (inicio < limite) inicio = limite;
  const semanas: string[] = [];
  for (let s = inicio; s < atual; s = somarDias(s, 7)) semanas.push(s);
  return semanas;
}

export function fecharSemana(a: AvaliacaoSemana): SemanaFechada {
  if (a.estado === 'em-andamento') throw new Error(`a semana de ${a.inicio} ainda não terminou`);
  return { inicio: a.inicio, estado: a.estado, metas: a.metas };
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "#estudo: 3 de 4 dias úteis". */
export function descreverMeta(m: ResultadoMeta): string {
  return `#${m.etiqueta}: ${m.feitos} de ${plural(m.vezes, m.dias === 'uteis' ? 'dia útil' : 'dia', m.dias === 'uteis' ? 'dias úteis' : 'dias')}`;
}

export const descreverSequencia = (n: number) =>
  n === 0 ? 'Nenhuma semana na sequência ainda.' : `Sequência: ${plural(n, 'semana', 'semanas')}.`;

/**
 * O texto do aviso de domingo sobre a semana em andamento. `sequenciaAntes`: a sequência sem a
 * semana atual (o que fica guardado se ela não cumprir).
 */
export function avisoDaSemana(a: AvaliacaoSemana, sequenciaAntes: number): { titulo: string; corpo: string; linhas: string[] } {
  const metas = a.metas.map(descreverMeta);
  if (a.estado === 'cumprida') {
    const seq = descreverSequencia(sequenciaAntes + 1);
    return { titulo: '🏁 Semana cumprida', corpo: `${seq} ${metas.join(' · ')}`, linhas: [seq, ...metas] };
  }
  const faltam = a.metas.filter((m) => m.feitos < m.vezes).map(descreverMeta);
  const falta = `Falta: ${faltam.join(' · ')}.`;
  if (a.congelados > 0) {
    const texto = 'Semana com dias congelados (férias, pausa ou antes de ligar): não quebra a sequência.';
    const seq = descreverSequencia(sequenciaAntes);
    return { titulo: '🧊 Semana com descanso', corpo: `${texto} ${seq}`, linhas: [texto, seq, falta] };
  }
  const recomeca = sequenciaAntes > 0 ? [`Sua sequência de ${plural(sequenciaAntes, 'semana', 'semanas')} recomeça se não fechar.`] : [];
  const linhas = [falta, 'Dá até meia-noite.', ...recomeca];
  return { titulo: '🗓️ Fechando a semana', corpo: linhas.join(' '), linhas };
}

export interface EntradaAvisoDaSemana {
  readonly config: ConfigSemana;
  readonly atual: AvaliacaoSemana;
  readonly sequenciaAntes: number;
  readonly hoje: string;
  /** "HH:MM" no fuso do aparelho. */
  readonly agora: string;
  /** As férias dos avisos (#38): nelas, nenhum aviso sai. */
  readonly ferias: Ferias | null;
  /** As missões (#17) ainda não marcadas nesta semana: o prazo delas também é domingo. */
  readonly missoesPendentes?: readonly string[];
}

/**
 * O aviso do domingo desta semana, com o resultado até agora (o app refaz a cada mudança,
 * então sai com o que valer na hora). Nada se a semana está desligada, pausada, sem horário,
 * se o domingo cai nas férias dos avisos ou se o horário de hoje já passou.
 */
export function planejarAvisoDaSemana({
  config,
  atual,
  sequenciaAntes,
  hoje,
  agora,
  ferias,
  missoesPendentes = [],
}: EntradaAvisoDaSemana): AvisoPlanejado | null {
  if (!config.ligada || config.aviso === null || pausada(config)) return null;
  const domingo = somarDias(atual.inicio, 6);
  if (emFerias(domingo, ferias) || (domingo === hoje && config.aviso <= agora)) return null;
  const semana = avisoDaSemana(atual, sequenciaAntes);
  const missoes = missoesPendentes.length > 0 ? [`Missões: falta ${missoesPendentes.join(' · ')}.`] : [];
  const titulo = semana.titulo;
  const corpo = [semana.corpo, ...missoes].join(' ');
  const linhas = [...semana.linhas, ...missoes];
  return { id: ID_AVISO_SEMANA, tipo: 'semana', dia: domingo, hora: config.aviso, titulo, corpo, linhas, acoes: null, tarefaId: null };
}
