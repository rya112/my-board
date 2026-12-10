/** Tamanho de uma tarefa; define o XP base (regras em #14). */
export const ESFORCOS = ['P', 'M', 'G'] as const;
export type Esforco = (typeof ESFORCOS)[number];

export {
  AGENDA_PADRAO,
  type ConfigAgenda,
  descreverEvento,
  type EventoAgenda,
  type EventoDoDia,
  eventosDoDia,
  janelaDaAgenda,
  lerConfigAgenda,
} from './agenda.ts';
export {
  type AcoesDoAviso,
  AVISOS_PADRAO,
  type AvisoPlanejado,
  type ConfigAvisos,
  DIAS_AGENDADOS,
  type EntradaPlano,
  emFerias,
  type Ferias,
  ID_AVISOS_MAX,
  ID_AVISOS_MIN,
  lerConfigAvisos,
  MAX_LINHAS_AVISO,
  planejarAvisos,
  validarConfigAvisos,
} from './avisos.ts';
export {
  abrirBackup,
  BACKUP_PADRAO,
  type ConfigBackup,
  type ConteudoBackup,
  cifrarBackup,
  ErroBackup,
  FORMATO_BACKUP,
  INTERVALO_LEMBRETE_BACKUP,
  ITERACOES_PBKDF2,
  type LinhaBackup,
  lembrarBackup,
  lerConfigBackup,
  MAX_ITERACOES,
  MIN_ITERACOES,
  MIN_SENHA,
  type MotivoErroBackup,
  type OpcoesCifrar,
  resumirBackup,
  type ValorBackup,
  VERSAO_BACKUP,
  validarConteudo,
  validarSenha,
} from './backup.ts';
export {
  DIAS_SEMANA,
  type DiaSemana,
  dataValida,
  descreverProposta,
  descreverRecorrencia,
  horaValida,
  MAX_TITULO,
  ORDENS_NO_MES,
  type OrdemNoMes,
  type Proposta,
  type Recorrencia,
  recorrenciaValida,
  TIPOS_CAPTURA,
  type TipoCaptura,
  validarProposta,
} from './captura.ts';
export { diaCurto, diaNoFuso, FUSO_PADRAO, horaNoFuso, minutosDoDia, somarDias } from './datas.ts';
export {
  type ConfigIa,
  chaveIaValida,
  IA_PADRAO,
  instrucoesIa,
  LIMITE_IA_MAX,
  LIMITE_IA_PADRAO,
  lerConfigIa,
  lerRespostaIa,
  MODELO_IA,
  type MotivoFalhaIa,
  mensagemFalhaIa,
  pedidoIa,
  pedidosHoje,
  type ResultadoIa,
  schemaProposta,
  somarPedido,
  type UsoIa,
  VERSAO_API_IA,
  validarConfigIa,
} from './ia.ts';
export type { Ideia, RepositorioIdeias } from './ideias.ts';
export { propostaSimples } from './interpretar.ts';
export { ocorreEm, proximaOcorrencia } from './recorrencia.ts';
export type { NovaTarefa, RepositorioTarefas, TarefaResumo, TarefasDoDia } from './tarefas.ts';
