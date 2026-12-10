/**
 * Agenda (#11) do lado web: o calendário do próprio Android, só para ler, pelo
 * CalendarioPlugin.java. No navegador (desenvolvimento e testes), uma agenda de exemplo.
 * Os eventos não são gravados nem saem do aparelho.
 */

import { Capacitor, registerPlugin } from '@capacitor/core';
import { type ConfigAgenda, type EventoAgenda, type EventoDoDia, eventosDoDia, janelaDaAgenda } from '@my-board/core';

export type PermissaoAgenda = 'concedida' | 'negada' | 'perguntar';

export interface Calendario {
  readonly id: string;
  readonly nome: string;
  /** A conta dona do calendário (ex.: o Google da pessoa); só aparece na tela. */
  readonly conta: string;
  /** "#RRGGBB". */
  readonly cor: string;
}

/** O calendário do aparelho. */
export interface Agenda {
  permissao(): Promise<PermissaoAgenda>;
  /** Abre o pedido do Android. Só chamar quando a pessoa liga a agenda. */
  pedirPermissao(): Promise<PermissaoAgenda>;
  calendarios(): Promise<Calendario[]>;
  /** Ocorrências entre `de` e `ate` (milissegundos), de todos os calendários. */
  eventos(de: number, ate: number): Promise<EventoAgenda[]>;
}

interface CalendarioPlugin {
  checkPermissions(): Promise<{ calendario: string }>;
  requestPermissions(opcoes: { permissions: string[] }): Promise<{ calendario: string }>;
  calendarios(): Promise<{ calendarios: Calendario[] }>;
  eventos(opcoes: { de: number; ate: number }): Promise<{ eventos: EventoAgenda[] }>;
}

function traduzir(estado: string): PermissaoAgenda {
  if (estado === 'granted') return 'concedida';
  if (estado === 'denied') return 'negada';
  return 'perguntar';
}

/** No aparelho, o plugin; no navegador, a agenda de exemplo. */
export function agendaDoAparelho(dia: () => string, rotinaDeExemplo: () => readonly EventoAgenda[] = () => []): Agenda {
  if (!Capacitor.isNativePlatform()) return agendaDeExemplo(dia, rotinaDeExemplo);
  const plugin = registerPlugin<CalendarioPlugin>('Calendario');
  return {
    permissao: async () => traduzir((await plugin.checkPermissions()).calendario),
    pedirPermissao: async () => traduzir((await plugin.requestPermissions({ permissions: ['calendario'] })).calendario),
    calendarios: async () => (await plugin.calendarios()).calendarios,
    eventos: async (de, ate) => (await plugin.eventos({ de, ate })).eventos,
  };
}

/** Para ver a agenda no navegador: dois calendários e três eventos no dia de hoje. */
/** `rotina`: os eventos do calendário "Rotina" de exemplo (#12), que entram como mais um calendário. */
export function agendaDeExemplo(dia: () => string, rotina: () => readonly EventoAgenda[] = () => []): Agenda {
  let permissao: PermissaoAgenda = 'perguntar';
  const hora = (d: string, h: number, m = 0) => {
    const [a, mes, di] = d.split('-').map(Number) as [number, number, number];
    return new Date(a, mes - 1, di, h, m).getTime();
  };
  return {
    permissao: async () => permissao,
    async pedirPermissao() {
      permissao = 'concedida';
      return permissao;
    },
    calendarios: async () => [
      { id: 'exemplo-pessoal', nome: 'Pessoal', conta: 'exemplo', cor: '#2E7D32' },
      { id: 'exemplo-trabalho', nome: 'Trabalho', conta: 'exemplo', cor: '#1565C0' },
      ...(rotina().length > 0 ? [{ id: 'exemplo-rotina', nome: 'Rotina', conta: 'My Board', cor: '#6A4FBF' }] : []),
    ],
    async eventos(de, ate) {
      const d = dia();
      const meiaNoite = Date.parse(`${d}T00:00:00Z`);
      const todos: EventoAgenda[] = [
        {
          id: 'ex-1',
          titulo: 'Aniversário da Ana',
          inicio: meiaNoite,
          fim: meiaNoite + 86_400_000,
          diaInteiro: true,
          calendario: 'exemplo-pessoal',
        },
        {
          id: 'ex-2',
          titulo: 'Reunião de equipe',
          inicio: hora(d, 9),
          fim: hora(d, 10),
          diaInteiro: false,
          calendario: 'exemplo-trabalho',
        },
        { id: 'ex-3', titulo: 'Academia', inicio: hora(d, 18, 30), fim: hora(d, 19, 30), diaInteiro: false, calendario: 'exemplo-pessoal' },
      ];
      return [...todos, ...rotina()].filter((e) => e.fim > de && e.inicio < ate);
    },
  };
}

/** Quantos dias à frente o app lê: hoje e os avisos já agendados (a semana e um pouco). */
export const DIAS_DA_AGENDA = 14;

export type LeituraDaAgenda =
  | { readonly estado: 'desligada' }
  /** Ligada, mas o Android não deixa mais ler (a pessoa tirou a permissão nas configurações). */
  | { readonly estado: 'sem-permissao' }
  | { readonly estado: 'falhou' }
  | { readonly estado: 'ok'; readonly eventos: readonly EventoAgenda[] };

/** Os eventos dos calendários escolhidos, de `dia` até `dia + dias`. Nunca lança. */
export async function lerAgenda(agenda: Agenda, config: ConfigAgenda, dia: string, dias = DIAS_DA_AGENDA): Promise<LeituraDaAgenda> {
  if (!config.ligada) return { estado: 'desligada' };
  try {
    if ((await agenda.permissao()) !== 'concedida') return { estado: 'sem-permissao' };
    const { de, ate } = janelaDaAgenda(dia, dias);
    const ocultos = new Set(config.ocultos);
    const eventos = (await agenda.eventos(de, ate)).filter((e) => !ocultos.has(e.calendario));
    return { estado: 'ok', eventos };
  } catch (e) {
    return (e as { code?: string }).code === 'SEM_PERMISSAO' ? { estado: 'sem-permissao' } : { estado: 'falhou' };
  }
}

/** Os eventos a partir de um dia, para quem não precisa saber por que não vieram (os avisos). */
export type EventosAPartirDe = (dia: string) => Promise<readonly EventoAgenda[]>;

export function eventosParaAvisos(agenda: Agenda, config: () => Promise<ConfigAgenda>): EventosAPartirDe {
  return async (dia) => {
    const leitura = await lerAgenda(agenda, await config().catch(() => ({ ligada: false, ocultos: [] })), dia);
    return leitura.estado === 'ok' ? leitura.eventos : [];
  };
}

/** O que a tela Hoje mostra da agenda. */
export type AgendaDeHoje =
  | { readonly estado: 'desligada' | 'sem-permissao' | 'falhou' }
  | { readonly estado: 'ok'; readonly eventos: readonly EventoDoDia[] };

export async function agendaDeHoje(agenda: Agenda, config: ConfigAgenda, dia: string, fuso: string): Promise<AgendaDeHoje> {
  const leitura = await lerAgenda(agenda, config, dia, 0);
  return leitura.estado === 'ok' ? { estado: 'ok', eventos: eventosDoDia(leitura.eventos, dia, fuso) } : leitura;
}
