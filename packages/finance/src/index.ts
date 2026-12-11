/**
 * O subprojeto de finanças (ex-Jatobá, #19). Depende só de `core`; o app monta a aba e registra
 * o módulo (docs/subprojetos.md).
 */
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
export { MIGRACOES } from './migracoes.ts';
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
