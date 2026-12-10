/**
 * Os avisos no aparelho, pelo plugin de notificações locais. Só roda no app Android; quem
 * chama confere `Capacitor.isNativePlatform()`.
 */

import { LocalNotifications } from '@capacitor/local-notifications';
import { type AvisoPlanejado, ID_AVISO_SEMANA, ID_AVISOS_MIN } from '@my-board/core';
import { type AcaoDeAviso, CANAL_AVISOS, lerAcao, notificacaoDoAviso, TIPOS_DE_ACAO } from './notificacoes.ts';

export type Permissao = 'concedida' | 'negada' | 'perguntar';

function traduzir(estado: string): Permissao {
  if (estado === 'granted') return 'concedida';
  if (estado === 'denied') return 'negada';
  return 'perguntar';
}

export async function permissaoDosAvisos(): Promise<Permissao> {
  return traduzir((await LocalNotifications.checkPermissions()).display);
}

/** Abre o pedido do Android. Só chamar depois de a pessoa ligar os avisos. */
export async function pedirPermissaoDosAvisos(): Promise<Permissao> {
  return traduzir((await LocalNotifications.requestPermissions()).display);
}

let preparado: Promise<void> | null = null;

/** Canal (para a pessoa poder silenciar só os avisos) e botões; uma vez por abertura do app. */
function preparar(): Promise<void> {
  preparado ??= (async () => {
    await LocalNotifications.createChannel({
      id: CANAL_AVISOS,
      name: 'Resumo e check-in',
      description: 'Resumo da manhã, check-in da noite e fechamento da semana',
      importance: 3,
    });
    await LocalNotifications.registerActionTypes({ types: TIPOS_DE_ACAO });
  })().catch((e: unknown) => {
    preparado = null;
    throw e;
  });
  return preparado;
}

/**
 * Troca todos os avisos agendados pelo plano novo. Cancelar não tira da bandeja os que já
 * saíram: só desarma os que ainda não saíram.
 */
export async function agendarNoAparelho(plano: readonly AvisoPlanejado[]): Promise<void> {
  await preparar();
  // Os diários e o de domingo (#15), que vem logo depois.
  const ids = Array.from({ length: ID_AVISO_SEMANA - ID_AVISOS_MIN + 1 }, (_, i) => ({ id: ID_AVISOS_MIN + i }));
  await LocalNotifications.cancel({ notifications: ids });
  if (plano.length > 0) await LocalNotifications.schedule({ notifications: plano.map(notificacaoDoAviso) });
}

/**
 * Botões tocados nas notificações. Se o toque abriu o app do zero, o plugin guarda o evento
 * até este ouvinte existir.
 */
export function ouvirAcoesDosAvisos(ao: (acao: AcaoDeAviso) => void): () => Promise<void> {
  const ouvinte = LocalNotifications.addListener('localNotificationActionPerformed', (evento) => {
    const acao = lerAcao(evento);
    if (acao) ao(acao);
  });
  return async () => (await ouvinte).remove();
}
