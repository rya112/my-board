/**
 * Dias de calendário no fuso do usuário, como texto ISO (AAAA-MM-DD), o mesmo formato da
 * coluna `date` do banco. Funções puras: o "agora" sempre vem de fora.
 */

export const FUSO_PADRAO = 'America/Sao_Paulo';

/** O dia de `agora` no fuso informado. */
export function diaNoFuso(agora: Date, fuso: string = FUSO_PADRAO): string {
  // en-CA formata como AAAA-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
}

/** Soma (ou subtrai) dias a uma data AAAA-MM-DD, sem depender de fuso nem de horário de verão. */
export function somarDias(dia: string, dias: number): string {
  const [ano, mes, d] = dia.split('-').map(Number);
  if (ano === undefined || mes === undefined || d === undefined || Number.isNaN(ano + mes + d)) {
    throw new Error(`Data inválida: ${dia}`);
  }
  return new Date(Date.UTC(ano, mes - 1, d + dias)).toISOString().slice(0, 10);
}

const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;

/** "ter 08/12", para mensagens curtas. */
export function diaCurto(dia: string): string {
  const [ano, mes, d] = dia.split('-').map(Number);
  const semana = DIAS_SEMANA[new Date(Date.UTC(ano ?? 0, (mes ?? 1) - 1, d ?? 1)).getUTCDay()];
  return `${semana} ${String(d).padStart(2, '0')}/${String(mes).padStart(2, '0')}`;
}

/** A hora de `agora` no fuso informado, como "HH:MM" (24 h). */
export function horaNoFuso(agora: Date, fuso: string = FUSO_PADRAO): string {
  // h23: meia-noite sai "00", não "24".
  return new Intl.DateTimeFormat('en-GB', { timeZone: fuso, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(agora);
}

/** Minutos desde a meia-noite de um "HH:MM". */
export function minutosDoDia(hora: string): number {
  const [h, m] = hora.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}
