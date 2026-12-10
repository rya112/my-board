/**
 * Tarefas recorrentes (#13): em que dias uma recorrência acontece.
 *
 * Uma tarefa recorrente é uma linha só no banco, com a regra e o dia da primeira ocorrência
 * (`inicio`). Cada ocorrência existe só no seu dia: a de ontem que não foi concluída não
 * acumula como atrasada, fica só como perdida. Concluir uma ocorrência não muda as próximas.
 */
import { DIAS_SEMANA, type Recorrencia } from './captura.ts';
import { somarDias } from './datas.ts';

function partes(dia: string): [number, number, number] {
  const [a, m, d] = dia.split('-').map(Number);
  return [a ?? 0, m ?? 1, d ?? 1];
}

function diaDaSemana(dia: string): number {
  const [a, m, d] = partes(dia);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}

function diasNoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

/** A regra vale neste dia (sem olhar o início). */
function casa(r: Recorrencia, dia: string): boolean {
  const semana = diaDaSemana(dia);
  const [ano, mes, d] = partes(dia);
  switch (r.tipo) {
    case 'diaria':
      return true;
    case 'dias_uteis':
      return semana >= 1 && semana <= 5;
    case 'semanal':
      return r.dias.some((x) => DIAS_SEMANA.indexOf(x) === semana);
    case 'mensal':
      // Dia que o mês não tem (31 em abril, 30 em fevereiro): o último dia do mês.
      return d === Math.min(r.dia, diasNoMes(ano, mes));
    case 'mensal_semana': {
      if (DIAS_SEMANA.indexOf(r.dia) !== semana) return false;
      if (r.ordem === -1) return d + 7 > diasNoMes(ano, mes);
      return Math.ceil(d / 7) === r.ordem;
    }
  }
}

/** A tarefa que começa em `inicio` tem ocorrência em `dia`. */
export function ocorreEm(r: Recorrencia, inicio: string, dia: string): boolean {
  return dia >= inicio && casa(r, dia);
}

/** Toda regra válida acontece pelo menos uma vez em pouco mais de um ano. */
const LIMITE_BUSCA = 400;

/** A primeira ocorrência em `aPartirDe` ou depois (e nunca antes de `inicio`). */
export function proximaOcorrencia(r: Recorrencia, inicio: string, aPartirDe: string): string | null {
  let dia = aPartirDe > inicio ? aPartirDe : inicio;
  for (let i = 0; i < LIMITE_BUSCA; i++) {
    if (casa(r, dia)) return dia;
    dia = somarDias(dia, 1);
  }
  return null;
}
