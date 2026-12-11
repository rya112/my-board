/**
 * O subprojeto de finanças (ex-Jatobá, #19). Depende só de `core`; o app monta a aba e registra
 * o módulo (docs/subprojetos.md).
 */
export {
  apagarCategoria,
  apagarRegra,
  criarCategoria,
  criarRegra,
  type DetalheDaRegra,
  type EntradaDeRegra,
  editarCategoria,
  editarRegra,
  type InfoDaConta,
  listarContas,
  listarDetalhesDasRegras,
  listarUsoDasCategorias,
  renomearConta,
  type UsoDaCategoria,
} from './ajustes.ts';
export {
  type Assinatura,
  type Cobranca,
  chaveDoEstabelecimento,
  desfazerIgnorarAssinatura,
  detectarAssinaturas,
  ignorarAssinatura,
  type ListaDeAssinaturas,
  listarAssinaturas,
  mesmoDiaNoMesSeguinte,
} from './assinaturas.ts';
export {
  aprovarSugestoes,
  categoriasPorNome,
  categorizar,
  definirCategoria,
  ErroCategoria,
  gravarRegra,
  type LinhaRevisao,
  listarCategorias,
  listarParaRevisar,
  listarRegras,
} from './categorias.ts';
export {
  C6_FATURA,
  decodificarTexto,
  detectarLeiaute,
  dividirCsv,
  ErroCsv,
  type FormatoData,
  LEIAUTES_CSV,
  type LeiauteCsv,
  lerCsv,
  lerData,
  lerParcela,
  normalizarCabecalho,
} from './csv.ts';
export { type Centavos, casasDaMoeda, formatarDinheiro, paraCentavos } from './dinheiro.ts';
export { contarSuspeitos, ErroDuplicado, listarSuspeitos, marcarSuspeitos, type ParSuspeito, resolverSuspeito } from './duplicados.ts';
export type { Extrato, LancamentoLido, Leitura, Parcela, TipoConta } from './extrato.ts';
export {
  contarLancamentos,
  ErroImportacao,
  type FiltroLancamentos,
  importarArquivo,
  impressoesDigitais,
  type LinhaLancamento,
  lerArquivoDeExtrato,
  listarLancamentos,
  MAX_BYTES_IMPORTACAO,
  mesDaFatura,
  mesDe,
  type ResultadoImportacao,
  type ResumoDoExtrato,
  sha256,
} from './importacao.ts';
export {
  contarDadosDoFinance,
  ErroConferencia,
  ErroJatoba,
  type ExportacaoDoJatoba,
  FORMATO_JATOBA,
  lerExportacaoDoJatoba,
  MAX_BYTES_JATOBA,
  type MesConferido,
  type ResultadoDoJatoba,
  type TotaisDoMes,
  trazerDoJatoba,
} from './jatoba.ts';
export { type DetalheDoLancamento, lerLancamento, reabrirRevisao } from './lancamento.ts';
export { lerMes, listarMeses, type ResumoDoMes, resumoDoMes, somarMeses, type TotalDaCategoria } from './mes.ts';
export {
  apagarMeta,
  apagarMovimento,
  arquivarMeta,
  calcularProgresso,
  criarMeta,
  ErroMeta,
  editarMeta,
  type LancamentoDeInvestimento,
  lerPrazo,
  lerValor,
  ligarLancamento,
  listarInvestimentosSemMeta,
  listarMetas,
  listarMovimentos,
  type MovimentoMeta,
  type ProgressoMeta,
  registrarMovimento,
  type SituacaoMeta,
} from './metas.ts';
export { MIGRACOES } from './migracoes.ts';
export { criarFinance, MODULO_FINANCE, ROTA_FINANCE, TABELAS_FINANCE } from './modulo.ts';
export { dataOfx, decodificarOfx, ErroOfx, lerOfx, parcelaDoTexto } from './ofx.ts';
export {
  CATEGORIAS_DO_BANCO,
  type Categoria,
  type Direcao,
  ehEstorno,
  limparDescricao,
  normalizarTexto,
  type OrigemCategoria,
  ordenarRegras,
  type ParaCategorizar,
  type Regra,
  regraCasa,
  type Sugestao,
  sugerirCategoria,
  type TipoCategoria,
} from './regras.ts';
