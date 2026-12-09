/** Tamanho de uma tarefa; define o XP base (regras em #14). */
export const ESFORCOS = ['P', 'M', 'G'] as const;
export type Esforco = (typeof ESFORCOS)[number];

/**
 * Contrato que cada subprojeto (finance, trip) cumpre para entrar no My Board.
 * Começa mínimo; cards, tarefas sugeridas, comandos e jobs chegam com #18.
 */
export interface Subprojeto {
  readonly id: string;
  readonly nome: string;
  /** Variável do .env que liga o subprojeto. Desligado por padrão. */
  readonly variavelAtivacao: string;
}

export function subprojetoAtivo(subprojeto: Subprojeto, env: Readonly<Record<string, string | undefined>>): boolean {
  return env[subprojeto.variavelAtivacao] === 'true';
}

export {
  DIAS_SEMANA,
  type DiaSemana,
  dataValida,
  descreverProposta,
  descreverRecorrencia,
  horaValida,
  MAX_TITULO,
  type Proposta,
  propostaSimples,
  type Recorrencia,
  TIPOS_CAPTURA,
  type TipoCaptura,
  validarProposta,
} from './captura.ts';
export { diaCurto, diaNoFuso, FUSO_PADRAO, horaNoFuso, minutosDoDia, somarDias } from './datas.ts';
