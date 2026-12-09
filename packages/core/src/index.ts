/** Tamanho de uma tarefa; define o XP base (regras em #14). */
export const ESFORCOS = ['P', 'M', 'G'] as const;
export type Esforco = (typeof ESFORCOS)[number];

export {
  DIAS_SEMANA,
  type DiaSemana,
  dataValida,
  descreverProposta,
  descreverRecorrencia,
  horaValida,
  MAX_TITULO,
  type Proposta,
  type Recorrencia,
  TIPOS_CAPTURA,
  type TipoCaptura,
  validarProposta,
} from './captura.ts';
export { diaCurto, diaNoFuso, FUSO_PADRAO, horaNoFuso, minutosDoDia, somarDias } from './datas.ts';
export type { Ideia, RepositorioIdeias } from './ideias.ts';
export { propostaSimples } from './interpretar.ts';
export type { NovaTarefa, RepositorioTarefas, TarefaResumo, TarefasDoDia } from './tarefas.ts';
