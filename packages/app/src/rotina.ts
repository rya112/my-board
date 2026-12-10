/**
 * Rotina (#12) do lado web: o calendário "Rotina" do aparelho, pelo CalendarioPlugin.java.
 * No navegador (desenvolvimento e testes), um calendário de exemplo em memória.
 */

import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  DIAS_DA_ROTINA,
  diferencaRotina,
  type EventoAgenda,
  type EventoRotina,
  type OcorrenciaRotina,
  planejarRotina,
  suspensaoDaRotina,
} from '@my-board/core';
import { type Agenda, lerAgenda, type PermissaoAgenda } from './agenda.ts';
import type { Dados } from './dados.ts';

/** O calendário "Rotina": o único em que o app escreve. */
export interface CalendarioRotina {
  /** Ler e escrever na agenda (o Android não separa por calendário). */
  permissao(): Promise<PermissaoAgenda>;
  /** Abre o pedido do Android. Só chamar quando a pessoa liga a rotina. */
  pedirPermissao(): Promise<PermissaoAgenda>;
  /** Cria o calendário, se ainda não existe. */
  preparar(fuso: string): Promise<void>;
  /** Os eventos do "Rotina" que começam em `de` ou depois. */
  eventos(de: number): Promise<EventoRotina[]>;
  aplicar(apagar: readonly string[], inserir: readonly OcorrenciaRotina[], fuso: string): Promise<void>;
  /** Tira o calendário "Rotina" do aparelho, com os eventos. */
  apagar(): Promise<void>;
}

interface PluginRotina {
  checkPermissions(): Promise<{ rotina: string }>;
  requestPermissions(opcoes: { permissions: string[] }): Promise<{ rotina: string }>;
  prepararRotina(opcoes: { fuso: string }): Promise<{ id: string }>;
  eventosRotina(opcoes: { de: number }): Promise<{ eventos: EventoRotina[] }>;
  aplicarRotina(opcoes: { apagar: readonly string[]; inserir: readonly OcorrenciaRotina[]; fuso: string }): Promise<unknown>;
  apagarRotina(): Promise<void>;
}

function traduzir(estado: string): PermissaoAgenda {
  if (estado === 'granted') return 'concedida';
  if (estado === 'denied') return 'negada';
  return 'perguntar';
}

/** No aparelho, o plugin; no navegador, `exemplo`. */
export function rotinaDoAparelho(exemplo: CalendarioRotina): CalendarioRotina {
  if (!Capacitor.isNativePlatform()) return exemplo;
  const plugin = registerPlugin<PluginRotina>('Calendario');
  return {
    permissao: async () => traduzir((await plugin.checkPermissions()).rotina),
    pedirPermissao: async () => traduzir((await plugin.requestPermissions({ permissions: ['rotina'] })).rotina),
    preparar: async (fuso) => void (await plugin.prepararRotina({ fuso })),
    eventos: async (de) => (await plugin.eventosRotina({ de })).eventos,
    aplicar: async (apagar, inserir, fuso) => void (await plugin.aplicarRotina({ apagar, inserir, fuso })),
    apagar: () => plugin.apagarRotina(),
  };
}

export const ID_CALENDARIO_EXEMPLO = 'exemplo-rotina';

/** O calendário "Rotina" em memória; `comoAgenda` deixa a agenda de exemplo mostrar os eventos. */
export function rotinaDeExemplo(): CalendarioRotina & { comoAgenda(): EventoAgenda[] } {
  let permissao: PermissaoAgenda = 'perguntar';
  let existe = false;
  let gravados: EventoRotina[] = [];
  let n = 0;
  return {
    permissao: async () => permissao,
    async pedirPermissao() {
      permissao = 'concedida';
      return permissao;
    },
    async preparar() {
      existe = true;
    },
    eventos: async (de) => gravados.filter((e) => e.inicio >= de),
    async aplicar(apagar, inserir) {
      if (!existe) throw new Error('O calendário Rotina não existe.');
      const fora = new Set(apagar);
      gravados = [...gravados.filter((e) => !fora.has(e.id)), ...inserir.map((o) => ({ ...o, id: `rotina-${++n}` }))];
    },
    async apagar() {
      existe = false;
      gravados = [];
    },
    comoAgenda: () => gravados.map((e) => ({ ...e, diaInteiro: false, calendario: ID_CALENDARIO_EXEMPLO })),
  };
}

export type ResultadoRotina =
  | { readonly estado: 'desligada' | 'sem-permissao' }
  | { readonly estado: 'falhou'; readonly erro: string }
  | { readonly estado: 'ok'; readonly eventos: number; readonly criados: number; readonly apagados: number };

/**
 * Deixa o calendário "Rotina" igual à rotina, de `agora` até oito semanas à frente. Os eventos
 * que já começaram ficam como estão. Dias de férias (dos avisos, ou um evento "Férias" na
 * agenda, se ela estiver ligada) ficam sem rotina.
 */
export async function sincronizarRotina({
  dados,
  calendario,
  agenda,
  hoje,
  agora,
  fuso,
}: {
  dados: Dados;
  calendario: CalendarioRotina;
  agenda: Agenda;
  hoje: string;
  agora: Date;
  fuso: string;
}): Promise<ResultadoRotina> {
  const config = await dados.configRotina();
  if (!config.ligada) return { estado: 'desligada' };
  if ((await calendario.permissao()) !== 'concedida') return { estado: 'sem-permissao' };
  try {
    await calendario.preparar(fuso);
    const [avisos, leitura] = await Promise.all([
      dados.avisos(),
      dados.configAgenda().then((c) => lerAgenda(agenda, c, hoje, DIAS_DA_ROTINA)),
    ]);
    const suspenso = suspensaoDaRotina(avisos.ferias, leitura.estado === 'ok' ? leitura.eventos : [], fuso);
    const desde = agora.getTime();
    const plano = planejarRotina({ blocos: config.blocos, hoje, fuso, suspenso }).filter((o) => o.inicio >= desde);
    const { apagar, inserir } = diferencaRotina(await calendario.eventos(desde), plano);
    if (apagar.length > 0 || inserir.length > 0) await calendario.aplicar(apagar, inserir, fuso);
    return { estado: 'ok', eventos: plano.length, criados: inserir.length, apagados: apagar.length };
  } catch (e) {
    if ((e as { code?: string }).code === 'SEM_PERMISSAO') return { estado: 'sem-permissao' };
    return { estado: 'falhou', erro: e instanceof Error ? e.message : String(e) };
  }
}

/** Várias rodadas seguidas, como uma só: o estado e o total da última, as mudanças somadas. */
export function somarRodadas(rodadas: readonly ResultadoRotina[]): ResultadoRotina | null {
  const ultima = rodadas.at(-1);
  if (ultima?.estado !== 'ok') return ultima ?? null;
  const ok = rodadas.filter((r) => r.estado === 'ok');
  return {
    estado: 'ok',
    eventos: ultima.eventos,
    criados: ok.reduce((n, r) => n + r.criados, 0),
    apagados: ok.reduce((n, r) => n + r.apagados, 0),
  };
}
