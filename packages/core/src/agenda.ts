/**
 * Agenda (#11): os eventos do calendário do próprio Android, só para ler. Quem consulta o
 * calendário é o app (CalendarioPlugin.java); aqui, puro, só o que mostrar em cada dia.
 * Nada do calendário sai do aparelho.
 */
import { diaNoFuso, horaNoFuso, somarDias } from './datas.ts';

/** Uma ocorrência de evento como o Android entrega (recorrentes já vêm expandidos). */
export interface EventoAgenda {
  readonly id: string;
  readonly titulo: string;
  /** Instantes em milissegundos. No "dia todo", meia-noite UTC do primeiro dia e do dia seguinte ao último. */
  readonly inicio: number;
  readonly fim: number;
  readonly diaInteiro: boolean;
  readonly calendario: string;
}

/** Um evento como aparece num dia. */
export interface EventoDoDia {
  readonly id: string;
  readonly titulo: string;
  /** "HH:MM" de início neste dia; `null` no dia todo ou se começou num dia anterior. */
  readonly hora: string | null;
  /** "HH:MM" de fim, se termina neste dia. */
  readonly ate: string | null;
  readonly diaInteiro: boolean;
}

const SEM_TITULO = '(sem título)';

const diaUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Os eventos que tocam `dia` (no fuso do aparelho): dia todo primeiro, depois pela hora. */
export function eventosDoDia(eventos: readonly EventoAgenda[], dia: string, fuso: string): EventoDoDia[] {
  const doDia: EventoDoDia[] = [];
  for (const e of eventos) {
    const titulo = e.titulo.trim() || SEM_TITULO;
    if (e.diaInteiro) {
      // O fim do dia todo é exclusivo: um evento de um dia termina na meia-noite seguinte.
      if (diaUtc(e.inicio) <= dia && dia < diaUtc(e.fim)) doDia.push({ id: e.id, titulo, hora: null, ate: null, diaInteiro: true });
      continue;
    }
    const comeca = diaNoFuso(new Date(e.inicio), fuso);
    // Termina na meia-noite em ponto: não entra no dia seguinte.
    const termina = e.fim > e.inicio ? diaNoFuso(new Date(e.fim - 1), fuso) : comeca;
    if (dia < comeca || dia > termina) continue;
    doDia.push({
      id: e.id,
      titulo,
      hora: comeca === dia ? horaNoFuso(new Date(e.inicio), fuso) : null,
      ate: termina === dia && e.fim > e.inicio ? horaNoFuso(new Date(e.fim), fuso) : null,
      diaInteiro: false,
    });
  }
  const chave = (e: EventoDoDia) => (e.diaInteiro ? '' : (e.hora ?? '00:00'));
  return doDia.sort((a, b) => chave(a).localeCompare(chave(b)));
}

/** "Dia todo: Aniversário", "09:00–10:00 Dentista", "até 08:00 Plantão". */
export function descreverEvento(e: EventoDoDia): string {
  if (e.diaInteiro) return `Dia todo: ${e.titulo}`;
  if (e.hora === null) return e.ate ? `até ${e.ate} ${e.titulo}` : `${e.titulo} (o dia todo)`;
  return `${e.hora}${e.ate ? `–${e.ate}` : ''} ${e.titulo}`;
}

/** De `dia` até `dia + dias`, em instantes, com folga de um dia para os fusos e o dia todo. */
export function janelaDaAgenda(dia: string, dias: number): { de: number; ate: number } {
  return { de: Date.parse(`${somarDias(dia, -1)}T00:00:00Z`), ate: Date.parse(`${somarDias(dia, dias + 1)}T00:00:00Z`) };
}

/**
 * Ligada ou não e quais calendários ficam de fora. Guardar os de fora (e não os de dentro)
 * faz um calendário novo, ou os de outro aparelho depois de um backup, entrarem sozinhos.
 */
export interface ConfigAgenda {
  readonly ligada: boolean;
  readonly ocultos: readonly string[];
}

export const AGENDA_PADRAO: ConfigAgenda = { ligada: false, ocultos: [] };

export function lerConfigAgenda(valor: unknown): ConfigAgenda {
  if (typeof valor !== 'object' || valor === null) return AGENDA_PADRAO;
  const v = valor as Record<string, unknown>;
  const ocultos = Array.isArray(v.ocultos) ? v.ocultos.filter((x): x is string => typeof x === 'string') : [];
  return { ligada: v.ligada === true, ocultos };
}
