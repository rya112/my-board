import { diaNoFuso, horaNoFuso, minutosDoDia } from '@my-board/core';
import { and, eq } from 'drizzle-orm';
import type { InlineKeyboardMarkup } from 'grammy/types';
import { marcacao, type Tela, telaDoDia, telaManha } from '../bot/mensagens.ts';
import type { Banco } from '../db/cliente.ts';
import { avisosEnviados } from '../db/schema.ts';
import type { RepositorioTarefas } from '../tarefas/repositorio.ts';
import { type ConfigAvisos, emFerias } from './rotina.ts';

export type TipoAviso = 'manha' | 'noite';

/**
 * Até quanto tempo depois do horário um aviso ainda sai. Cobre o app reiniciando ou o
 * servidor voltando de uma queda; depois disso, o aviso daquele dia é pulado.
 */
export const JANELA_MINUTOS = 120;

/** Os avisos que deveriam estar saindo agora (no fuso do usuário), fora das férias. */
export function avisosDevidos(agora: Date, fuso: string, config: ConfigAvisos): { tipo: TipoAviso; dia: string }[] {
  const dia = diaNoFuso(agora, fuso);
  if (emFerias(dia, config.ferias)) return [];
  const minuto = minutosDoDia(horaNoFuso(agora, fuso));
  const horarios: [TipoAviso, string | null][] = [
    ['manha', config.resumoManha],
    ['noite', config.checkinNoite],
  ];
  return horarios
    .filter((h): h is [TipoAviso, string] => h[1] !== null)
    .filter(([, hora]) => {
      const inicio = minutosDoDia(hora);
      // A janela não passa da meia-noite: o aviso é daquele dia.
      return minuto >= inicio && minuto < Math.min(inicio + JANELA_MINUTOS, 24 * 60);
    })
    .map(([tipo]) => ({ tipo, dia }));
}

export interface RepositorioAvisos {
  /** Marca o aviso como enviado. `false` se já estava marcado (outro envio chegou antes). */
  reservar(tipo: TipoAviso, dia: string, chatId: number): Promise<boolean>;
  /** Desfaz a marca quando o envio falha, para tentar de novo no próximo ciclo. */
  liberar(tipo: TipoAviso, dia: string, chatId: number): Promise<void>;
}

export function criarRepositorioAvisos({ db }: Pick<Banco, 'db'>): RepositorioAvisos {
  return {
    async reservar(tipo, dia, chatId) {
      const linhas = await db
        .insert(avisosEnviados)
        .values({ tipo, dia, chatId })
        .onConflictDoNothing()
        .returning({ tipo: avisosEnviados.tipo });
      return linhas.length > 0;
    },
    async liberar(tipo, dia, chatId) {
      await db
        .delete(avisosEnviados)
        .where(and(eq(avisosEnviados.tipo, tipo), eq(avisosEnviados.dia, dia), eq(avisosEnviados.chatId, chatId)));
    },
  };
}

/** O pedaço da API do Telegram que o agendador usa (o `bot.api` do grammY serve). */
export interface EnviadorTelegram {
  sendMessage(chatId: number, texto: string, outros: { parse_mode: 'HTML'; reply_markup?: InlineKeyboardMarkup }): Promise<unknown>;
}

export interface Agendador {
  iniciar(): void;
  parar(): void;
  /** Um ciclo: envia o que estiver devido. Exposto para testes. */
  executar(): Promise<void>;
}

export function criarAgendador(opcoes: {
  api: EnviadorTelegram;
  chats: readonly number[];
  tarefas: RepositorioTarefas;
  avisos: RepositorioAvisos;
  config: ConfigAvisos;
  fuso: string;
  miniAppUrl?: string;
  intervaloMs?: number;
  agora?: () => Date;
  log?: (mensagem: string) => void;
}): Agendador {
  const agora = opcoes.agora ?? (() => new Date());
  const log = opcoes.log ?? console.log;
  let timer: ReturnType<typeof setInterval> | undefined;
  let rodando = false;

  async function montar(tipo: TipoAviso, dia: string): Promise<Tela> {
    const doDia = await opcoes.tarefas.doDia(dia);
    return tipo === 'manha' ? telaManha(doDia, dia, opcoes.miniAppUrl) : telaDoDia(doDia, dia, 'n');
  }

  async function executar() {
    // Um ciclo lento (Telegram ou banco demorando) não se sobrepõe ao próximo.
    if (rodando) return;
    rodando = true;
    try {
      for (const { tipo, dia } of avisosDevidos(agora(), opcoes.fuso, opcoes.config)) {
        let tela: Tela | undefined;
        for (const chat of opcoes.chats) {
          if (!(await opcoes.avisos.reservar(tipo, dia, chat))) continue;
          try {
            tela ??= await montar(tipo, dia);
            await opcoes.api.sendMessage(chat, tela.texto, {
              parse_mode: 'HTML',
              ...(tela.teclado.length > 0 ? { reply_markup: marcacao(tela) } : {}),
            });
          } catch (erro) {
            await opcoes.avisos.liberar(tipo, dia, chat);
            log(
              `Aviso ${tipo} de ${dia} para o chat ${chat} falhou; nova tentativa no próximo ciclo: ${erro instanceof Error ? erro.name : erro}`,
            );
          }
        }
      }
    } catch (erro) {
      // Banco fora do ar, por exemplo: o próximo ciclo tenta de novo.
      log(`Agendador de avisos: ${erro instanceof Error ? erro.name : erro}`);
    } finally {
      rodando = false;
    }
  }

  return {
    executar,
    iniciar() {
      if (timer) return;
      void executar();
      timer = setInterval(() => void executar(), opcoes.intervaloMs ?? 30_000);
      timer.unref();
    },
    parar() {
      clearInterval(timer);
      timer = undefined;
    },
  };
}
