/**
 * Spike da #34: confere no aparelho, antes de #35 e #38, que o banco SQLite e as
 * notificações locais funcionam. Tudo fica no aparelho; nada usa a rede.
 */

import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';

export interface Resultado {
  readonly nome: string;
  readonly ok: boolean;
  readonly detalhe: string;
}

/** Roda um teste e transforma qualquer erro em resultado, para nada quebrar a tela. */
export async function medir(nome: string, teste: () => Promise<string>): Promise<Resultado> {
  try {
    return { nome, ok: true, detalhe: await teste() };
  } catch (e) {
    return { nome, ok: false, detalhe: e instanceof Error ? e.message : String(e) };
  }
}

export function plataforma(): string {
  return `${Capacitor.getPlatform()} · ${navigator.userAgent.match(/Android [\d.]+/)?.[0] ?? 'sem Android'}`;
}

const BANCO = 'diagnostico';

/** Abre o banco, grava uma linha e conta. O número cresce a cada teste, mesmo depois de fechar o app. */
export async function testarBanco(): Promise<string> {
  if (!Capacitor.isNativePlatform()) throw new Error('só funciona no app Android');
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  const existe = (await sqlite.isConnection(BANCO, false)).result;
  const db = existe
    ? await sqlite.retrieveConnection(BANCO, false)
    : await sqlite.createConnection(BANCO, false, 'no-encryption', 1, false);
  await db.open();
  try {
    await db.execute('create table if not exists testes (id integer primary key, em text not null)');
    await db.run('insert into testes (em) values (?)', [new Date().toISOString()]);
    const { values } = await db.query('select count(*) as n from testes');
    const n = Number((values?.[0] as { n?: number } | undefined)?.n ?? 0);
    return `${n} ${n === 1 ? 'teste gravado' : 'testes gravados'} (feche o app e teste de novo: o número deve crescer)`;
  } finally {
    await sqlite.closeConnection(BANCO, false);
  }
}

/** Agenda uma notificação para daqui a `minutos`. Pede a permissão se ainda não tiver. */
export async function testarNotificacao(id: number, minutos: number): Promise<string> {
  if (!Capacitor.isNativePlatform()) throw new Error('só funciona no app Android');
  const permissao = await LocalNotifications.requestPermissions();
  if (permissao.display !== 'granted') throw new Error(`permissão de notificação: ${permissao.display}`);
  const quando = new Date(Date.now() + minutos * 60_000);
  await LocalNotifications.schedule({
    notifications: [
      {
        id,
        title: 'My Board',
        body: `Teste de lembrete agendado para ${quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
        schedule: { at: quando, allowWhileIdle: true },
      },
    ],
  });
  return `agendada para ${quando.toLocaleTimeString('pt-BR')}; confira se chega na hora`;
}

/** Alarme exato: sem ele, o Android pode atrasar o lembrete em alguns minutos. */
export async function testarAlarmeExato(): Promise<string> {
  if (!Capacitor.isNativePlatform()) throw new Error('só funciona no app Android');
  const { exact_alarm } = await LocalNotifications.checkExactNotificationSetting();
  if (exact_alarm !== 'granted') throw new Error(`alarme exato: ${exact_alarm} (os lembretes podem atrasar alguns minutos)`);
  return 'permitido';
}
