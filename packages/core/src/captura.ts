/**
 * Captura em linguagem natural (#7): a mensagem vira uma proposta, que só é gravada
 * depois do "Sim". Tudo aqui é puro; quem chama a IA é o app.
 */
import { diaCurto } from './datas.ts';
import { ESFORCOS, type Esforco } from './index.ts';

export const TIPOS_CAPTURA = ['tarefa', 'evento', 'ideia'] as const;
export type TipoCaptura = (typeof TIPOS_CAPTURA)[number];

export const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'] as const;
export type DiaSemana = (typeof DIAS_SEMANA)[number];

/** "1º", "2º", "3º", "4º" ou "último" de um dia da semana no mês. */
export const ORDENS_NO_MES = [1, 2, 3, 4, -1] as const;
export type OrdemNoMes = (typeof ORDENS_NO_MES)[number];

/**
 * Como uma tarefa se repete (#13); as ocorrências saem de recorrencia.ts.
 * `mensal` com um dia que o mês não tem (31 em abril) cai no último dia do mês.
 */
export type Recorrencia =
  | { readonly tipo: 'diaria' }
  | { readonly tipo: 'dias_uteis' }
  | { readonly tipo: 'semanal'; readonly dias: readonly DiaSemana[] }
  | { readonly tipo: 'mensal'; readonly dia: number }
  | { readonly tipo: 'mensal_semana'; readonly ordem: OrdemNoMes; readonly dia: DiaSemana };

export interface Proposta {
  readonly tipo: TipoCaptura;
  readonly titulo: string;
  /** AAAA-MM-DD; para recorrentes, a primeira ocorrência. */
  readonly data: string | null;
  /** HH:MM, 24 h. */
  readonly hora: string | null;
  readonly esforco: Esforco;
  readonly recorrencia: Recorrencia | null;
}

export const MAX_TITULO = 200;

export function dataValida(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [a, m, d] = texto.split('-').map(Number);
  const data = new Date(Date.UTC(a ?? 0, (m ?? 1) - 1, d ?? 1));
  return data.toISOString().slice(0, 10) === texto;
}

export function horaValida(texto: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(texto);
}

/** Recorrência válida (também para quem lê do banco ou da IA). */
export function recorrenciaValida(r: Recorrencia): boolean {
  switch (r.tipo) {
    case 'diaria':
    case 'dias_uteis':
      return true;
    case 'semanal':
      return r.dias.length > 0 && r.dias.every((d) => DIAS_SEMANA.includes(d));
    case 'mensal':
      return Number.isInteger(r.dia) && r.dia >= 1 && r.dia <= 31;
    case 'mensal_semana':
      return ORDENS_NO_MES.includes(r.ordem) && DIAS_SEMANA.includes(r.dia);
    default:
      return false;
  }
}

/**
 * Confere o que a IA devolveu além do que o schema garante: datas reais, hora válida,
 * título não vazio. Ideias não têm data, hora nem recorrência.
 * Devolve a proposta normalizada ou o motivo da recusa.
 */
export function validarProposta(p: Proposta): { ok: true; proposta: Proposta } | { ok: false; motivo: string } {
  const titulo = p.titulo.trim().replace(/\s+/g, ' ');
  if (!titulo) return { ok: false, motivo: 'título vazio' };
  if (!TIPOS_CAPTURA.includes(p.tipo)) return { ok: false, motivo: `tipo desconhecido: ${p.tipo}` };
  if (!ESFORCOS.includes(p.esforco)) return { ok: false, motivo: `esforço desconhecido: ${p.esforco}` };
  if (p.data !== null && !dataValida(p.data)) return { ok: false, motivo: `data inválida: ${p.data}` };
  if (p.hora !== null && !horaValida(p.hora)) return { ok: false, motivo: `hora inválida: ${p.hora}` };
  if (p.recorrencia !== null && !recorrenciaValida(p.recorrencia)) return { ok: false, motivo: 'recorrência inválida' };

  const base = { ...p, titulo: titulo.slice(0, MAX_TITULO) };
  return { ok: true, proposta: p.tipo === 'ideia' ? { ...base, data: null, hora: null, recorrencia: null } : base };
}

const NOMES_DIAS: Record<DiaSemana, string> = {
  dom: 'domingo',
  seg: 'segunda',
  ter: 'terça',
  qua: 'quarta',
  qui: 'quinta',
  sex: 'sexta',
  sab: 'sábado',
};

export function descreverRecorrencia(r: Recorrencia): string {
  switch (r.tipo) {
    case 'diaria':
      return 'todo dia';
    case 'dias_uteis':
      return 'nos dias úteis';
    case 'semanal': {
      const nomes = r.dias.map((d) => NOMES_DIAS[d]);
      const lista = nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}` : nomes[0];
      // O artigo concorda com o primeiro dia: "toda segunda e quarta", "todo sábado e domingo".
      const primeiro = r.dias[0];
      return `${primeiro === 'dom' || primeiro === 'sab' ? 'todo' : 'toda'} ${lista}`;
    }
    case 'mensal':
      return `todo dia ${r.dia}`;
    case 'mensal_semana': {
      const nome = NOMES_DIAS[r.dia];
      const masculino = r.dia === 'dom' || r.dia === 'sab';
      if (r.ordem === -1) return `${masculino ? 'todo último' : 'toda última'} ${nome} do mês`;
      return `${masculino ? 'todo' : 'toda'} ${r.ordem}${masculino ? 'º' : 'ª'} ${nome} do mês`;
    }
  }
}

function quando(p: Proposta, hoje: string): string {
  const partes: string[] = [];
  if (p.recorrencia) partes.push(descreverRecorrencia(p.recorrencia));
  if (p.data) {
    const dia = p.data === hoje ? 'hoje' : diaCurto(p.data);
    partes.push(p.recorrencia ? `a partir de ${dia}` : p.tipo === 'evento' ? `em ${dia}` : `para ${dia}`);
  } else if (p.tipo === 'tarefa' && !p.recorrencia) {
    partes.push('sem prazo');
  }
  if (p.hora) partes.push(`às ${p.hora}`);
  return partes.join(', ');
}

/** A pergunta de confirmação, em texto puro (quem formata é a tela). */
export function descreverProposta(p: Proposta, hoje: string): string {
  if (p.tipo === 'ideia') return `Guardar a ideia “${p.titulo}”?`;
  const acao = p.tipo === 'evento' ? 'Anotar o evento' : 'Criar a tarefa';
  const detalhes = quando(p, hoje);
  return `${acao} “${p.titulo}”${detalhes ? ` ${detalhes}` : ''}?`;
}
