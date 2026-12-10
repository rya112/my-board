/**
 * Tradução entre o plano dos avisos (core) e o plugin de notificações locais. Sem chamar o
 * plugin: só tipos, para dar para testar fora do aparelho.
 */

import type { ActionPerformed, ActionType, LocalNotificationSchema } from '@capacitor/local-notifications';
import type { AvisoPlanejado } from '@my-board/core';

export const CANAL_AVISOS = 'avisos';

const TIPO_TAREFA = 'myboard-tarefa';
const TIPO_ADIAR_TODAS = 'myboard-adiar-todas';

/** Os botões das notificações; registrados uma vez antes de agendar. */
export const TIPOS_DE_ACAO: ActionType[] = [
  {
    id: TIPO_TAREFA,
    actions: [
      { id: 'concluir', title: 'Concluir' },
      { id: 'adiar', title: 'Adiar para amanhã' },
    ],
  },
  { id: TIPO_ADIAR_TODAS, actions: [{ id: 'adiar-todas', title: 'Adiar todas para amanhã' }] },
];

/** O instante de "AAAA-MM-DD" às "HH:MM" no fuso do aparelho (o do WebView). */
export function instanteLocal(dia: string, hora: string): Date {
  const [a, m, d] = dia.split('-').map(Number);
  const [h, min] = hora.split(':').map(Number);
  return new Date(a ?? 0, (m ?? 1) - 1, d ?? 1, h ?? 0, min ?? 0, 0, 0);
}

export interface ExtraDoAviso {
  readonly aviso: AvisoPlanejado['tipo'];
  readonly dia: string;
  readonly tarefaId: string | null;
}

export function notificacaoDoAviso(a: AvisoPlanejado): LocalNotificationSchema {
  const extra: ExtraDoAviso = { aviso: a.tipo, dia: a.dia, tarefaId: a.tarefaId };
  return {
    id: a.id,
    title: a.titulo,
    body: a.corpo,
    largeBody: a.linhas.join('\n'),
    channelId: CANAL_AVISOS,
    schedule: { at: instanteLocal(a.dia, a.hora), allowWhileIdle: true },
    ...(a.acoes === 'tarefa' ? { actionTypeId: TIPO_TAREFA } : a.acoes === 'adiar-todas' ? { actionTypeId: TIPO_ADIAR_TODAS } : {}),
    extra,
  };
}

/** O que fazer quando a pessoa toca num botão (ou na própria notificação: `null`). */
export type AcaoDeAviso = { readonly tipo: 'concluir' | 'adiar'; readonly tarefaId: string } | { readonly tipo: 'adiar-todas' };

export function lerAcao(evento: ActionPerformed): AcaoDeAviso | null {
  const extra = evento.notification.extra as Partial<ExtraDoAviso> | null | undefined;
  if (!extra || (extra.aviso !== 'manha' && extra.aviso !== 'noite')) return null;
  switch (evento.actionId) {
    case 'concluir':
    case 'adiar':
      return typeof extra.tarefaId === 'string' && extra.tarefaId ? { tipo: evento.actionId, tarefaId: extra.tarefaId } : null;
    case 'adiar-todas':
      return { tipo: 'adiar-todas' };
    default:
      return null;
  }
}
