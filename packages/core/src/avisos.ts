/**
 * Lembretes locais (#38): resumo da manhã e check-in da noite. Aqui só o plano, puro:
 * quais avisos sair, quando e com que texto. Quem agenda no aparelho é o app.
 */

import { descreverEvento, type EventoAgenda, type EventoDoDia, eventosDoDia } from './agenda.ts';
import { dataValida, horaValida } from './captura.ts';
import { diaCurto, FUSO_PADRAO, somarDias } from './datas.ts';
import { ocorreEm } from './recorrencia.ts';
import type { TarefaResumo } from './tarefas.ts';

/** Período, inclusive nas duas pontas, em que nenhum aviso sai. */
export interface Ferias {
  readonly de: string;
  readonly ate: string;
}

export interface ConfigAvisos {
  /** Desligados até a pessoa ligar (é aí que o app pede a permissão). */
  readonly ligados: boolean;
  /** "HH:MM", ou `null` para não mandar. */
  readonly manha: string | null;
  readonly noite: string | null;
  readonly ferias: Ferias | null;
}

export const AVISOS_PADRAO: ConfigAvisos = { ligados: false, manha: '07:00', noite: '21:30', ferias: null };

/** Quantos dias à frente ficam agendados: sem abrir o app, os avisos seguem por duas semanas. */
export const DIAS_AGENDADOS = 14;

/** Faixa de ids das notificações dos avisos (o diagnóstico usa 9001 e 9002). */
export const ID_AVISOS_MIN = 1000;
export const ID_AVISOS_MAX = ID_AVISOS_MIN + DIAS_AGENDADOS * 2 - 1;
/** O aviso de domingo da semana cumprida (#15), logo depois dos diários. */
export const ID_AVISO_SEMANA = ID_AVISOS_MAX + 1;

/** Linhas do resumo expandido antes do "+N". */
export const MAX_LINHAS_AVISO = 6;

/** Erro de configuração para mostrar na tela, ou `null` se estiver boa. */
export function validarConfigAvisos(c: ConfigAvisos): string | null {
  if (c.manha !== null && !horaValida(c.manha)) return 'Horário da manhã inválido.';
  if (c.noite !== null && !horaValida(c.noite)) return 'Horário da noite inválido.';
  if (c.ferias) {
    if (!dataValida(c.ferias.de) || !dataValida(c.ferias.ate)) return 'Datas das férias inválidas.';
    if (c.ferias.ate < c.ferias.de) return 'As férias terminam antes de começar.';
  }
  return null;
}

/**
 * Lê o que estava gravado; o que faltar ou não fizer sentido volta ao padrão, campo a campo,
 * para uma gravação antiga ou estragada nunca impedir o app de abrir.
 */
export function lerConfigAvisos(valor: unknown): ConfigAvisos {
  const v = (typeof valor === 'object' && valor !== null ? valor : {}) as Record<string, unknown>;
  const hora = (x: unknown, padrao: string | null) => (x === null ? null : typeof x === 'string' && horaValida(x) ? x : padrao);
  const f = v.ferias as Record<string, unknown> | null | undefined;
  const ferias =
    f && typeof f.de === 'string' && typeof f.ate === 'string' && dataValida(f.de) && dataValida(f.ate) && f.de <= f.ate
      ? { de: f.de, ate: f.ate }
      : null;
  return {
    ligados: v.ligados === true,
    manha: hora(v.manha, AVISOS_PADRAO.manha),
    noite: hora(v.noite, AVISOS_PADRAO.noite),
    ferias,
  };
}

export function emFerias(dia: string, ferias: Ferias | null): boolean {
  return ferias !== null && ferias.de <= dia && dia <= ferias.ate;
}

/** O que os botões de uma notificação fazem. */
export type AcoesDoAviso = 'tarefa' | 'adiar-todas';

export interface AvisoPlanejado {
  readonly id: number;
  /** "semana": o aviso de domingo da semana cumprida (#15). */
  readonly tipo: 'manha' | 'noite' | 'semana';
  readonly dia: string;
  readonly hora: string;
  readonly titulo: string;
  /** Uma linha, para a notificação recolhida. */
  readonly corpo: string;
  /** A notificação expandida. */
  readonly linhas: readonly string[];
  /** "tarefa": concluir ou adiar a única tarefa do aviso; "adiar-todas": só no check-in com várias. */
  readonly acoes: AcoesDoAviso | null;
  readonly tarefaId: string | null;
}

export interface EntradaPlano {
  readonly config: ConfigAvisos;
  /** Hoje e agora ("HH:MM") no fuso do aparelho. */
  readonly hoje: string;
  readonly agora: string;
  /**
   * Tarefas abertas (as sem prazo são ignoradas, menos na contagem do resumo), com as
   * ocorrências de hoje das recorrentes que ainda estão em aberto.
   */
  readonly tarefas: readonly TarefaResumo[];
  /** As recorrentes (#13), com `prazo` = primeira ocorrência: geram as ocorrências dos próximos dias. */
  readonly recorrentes?: readonly TarefaResumo[];
  /** Eventos da agenda do aparelho (#11) nos dias do plano; entram no resumo da manhã. */
  readonly eventos?: readonly EventoAgenda[];
  /** Fuso do aparelho, para pôr os eventos no dia certo. */
  readonly fuso?: string;
  readonly dias?: number;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * As abertas que vencem até `dia` (atrasadas primeiro), como estarão nesse dia se nada mudar.
 * Ocorrência de recorrente só vale no próprio dia: não acumula como atrasada.
 */
function vencendoAte(tarefas: readonly TarefaResumo[], dia: string): TarefaResumo[] {
  return tarefas
    .filter((t) => t.prazo !== null && (t.recorrencia ? t.prazo === dia : t.prazo <= dia))
    .map((t, i) => ({ t, i }))
    .sort((a, b) => (a.t.prazo ?? '').localeCompare(b.t.prazo ?? '') || a.i - b.i)
    .map(({ t }) => t);
}

function linhasDe(tarefas: readonly TarefaResumo[], dia: string): string[] {
  const linhas = tarefas.slice(0, MAX_LINHAS_AVISO).map((t) => `• ${t.titulo}${t.prazo !== null && t.prazo < dia ? ' (atrasada)' : ''}`);
  const resto = tarefas.length - MAX_LINHAS_AVISO;
  if (resto > 0) linhas.push(`+${resto} no app`);
  return linhas;
}

/** "📅 09:00 Reunião, 14:00 Dentista": a agenda do dia numa linha (as primeiras). */
function linhaDaAgenda(eventos: readonly EventoDoDia[]): string[] {
  if (eventos.length === 0) return [];
  const primeiros = eventos.slice(0, MAX_LINHAS_AVISO).map(descreverEvento);
  const resto = eventos.length - primeiros.length;
  return [`📅 ${primeiros.join(', ')}${resto > 0 ? ` +${resto}` : ''}`];
}

function manha(
  id: number,
  dia: string,
  hora: string,
  tarefas: readonly TarefaResumo[],
  semPrazo: number,
  eventos: readonly EventoDoDia[],
): AvisoPlanejado {
  const vencem = vencendoAte(tarefas, dia);
  const atrasadas = vencem.filter((t) => (t.prazo ?? '') < dia).length;
  const titulo = `☀️ Bom dia · ${diaCurto(dia)}`;
  const sem = semPrazo > 0 ? [`Sem prazo: ${semPrazo}`] : [];
  const agenda = linhaDaAgenda(eventos);
  if (vencem.length === 0) {
    return {
      id,
      tipo: 'manha',
      dia,
      hora,
      titulo,
      corpo: ['Nada vence hoje. ✨', ...agenda].join(' '),
      linhas: [...agenda, 'Nada vence hoje. ✨', ...sem],
      acoes: null,
      tarefaId: null,
    };
  }
  const cabeca = `${vencem.length} para hoje${atrasadas > 0 ? `, ${plural(atrasadas, 'atrasada', 'atrasadas')}` : ''}`;
  const unica = vencem.length === 1 ? vencem[0] : undefined;
  return {
    id,
    tipo: 'manha',
    dia,
    hora,
    titulo,
    corpo: [`${cabeca}: ${vencem.map((t) => t.titulo).join(', ')}`, ...agenda].join(' '),
    linhas: [...agenda, `${cabeca}:`, ...linhasDe(vencem, dia), ...sem],
    acoes: unica ? 'tarefa' : null,
    tarefaId: unica?.id ?? null,
  };
}

function noite(id: number, dia: string, hora: string, tarefas: readonly TarefaResumo[]): AvisoPlanejado | null {
  const abertas = vencendoAte(tarefas, dia);
  const [unica] = abertas;
  if (!unica) return null;
  const titulo = '🌙 Check-in da noite';
  if (abertas.length === 1) {
    const corpo = `Ficou em aberto: ${unica.titulo}. Feito ou amanhã?`;
    return { id, tipo: 'noite', dia, hora, titulo, corpo, linhas: [corpo], acoes: 'tarefa', tarefaId: unica.id };
  }
  const cabeca = `${abertas.length} em aberto`;
  return {
    id,
    tipo: 'noite',
    dia,
    hora,
    titulo,
    corpo: `${cabeca}: ${abertas.map((t) => t.titulo).join(', ')}`,
    linhas: [`${cabeca}:`, ...linhasDe(abertas, dia)],
    acoes: 'adiar-todas',
    tarefaId: null,
  };
}

/**
 * Os avisos dos próximos dias, em ordem. O texto de cada dia supõe que nada muda até lá; o app
 * refaz o plano a cada mudança e a cada vez que abre, então o de hoje está sempre em dia.
 * Fora: dias de férias, horários que já passaram hoje e o check-in sem nada em aberto.
 */
export function planejarAvisos({
  config,
  hoje,
  agora,
  tarefas: abertas,
  recorrentes = [],
  eventos = [],
  fuso = FUSO_PADRAO,
  dias = DIAS_AGENDADOS,
}: EntradaPlano): AvisoPlanejado[] {
  if (!config.ligados) return [];
  const semPrazo = abertas.filter((t) => t.prazo === null).length;
  const plano: AvisoPlanejado[] = [];
  for (let i = 0; i < Math.min(dias, DIAS_AGENDADOS); i++) {
    const dia = somarDias(hoje, i);
    if (emFerias(dia, config.ferias)) continue;
    // Hoje, as ocorrências em aberto já vêm em `abertas` (as concluídas, não); depois, saem das regras.
    const doDia = recorrentes
      .filter((r) => i > 0 && r.recorrencia && r.prazo !== null && ocorreEm(r.recorrencia, r.prazo, dia))
      .map((r) => ({ ...r, prazo: dia }));
    const tarefas = doDia.length > 0 ? [...abertas, ...doDia] : abertas;
    const futuro = (hora: string) => i > 0 || hora > agora;
    if (config.manha !== null && futuro(config.manha)) {
      plano.push(manha(ID_AVISOS_MIN + i * 2, dia, config.manha, tarefas, semPrazo, eventosDoDia(eventos, dia, fuso)));
    }
    if (config.noite !== null && futuro(config.noite)) {
      const n = noite(ID_AVISOS_MIN + i * 2 + 1, dia, config.noite, tarefas);
      if (n) plano.push(n);
    }
  }
  return plano;
}
