import type { TipoConta } from './extrato.ts';

/** Categorias, regras e limpeza de descrições: a parte que não toca no banco. */

export type TipoCategoria = 'despesa' | 'receita' | 'movimentacao';
export type Direcao = 'saida' | 'entrada';
export type OrigemCategoria = 'manual' | 'regra' | 'banco' | 'estorno' | 'ia';

export interface Categoria {
  readonly id: number;
  readonly nome: string;
  readonly tipo: TipoCategoria;
}

export interface Regra {
  readonly id: number;
  /** Normalizado (normalizarTexto). */
  readonly padrao: string;
  readonly direcao: Direcao | null;
  readonly tipoConta: TipoConta | null;
  readonly categoriaId: number;
  readonly origem: 'sistema' | 'usuario';
}

/** Maiúsculo, sem acentos, espaços simples: é nesta forma que regras e descrições são comparadas. */
export function normalizarTexto(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Prefixos que os bancos põem antes do que interessa. A descrição original fica guardada. */
const PREFIXOS: readonly RegExp[] = [
  /^PIX\s+(ENVIADO|RECEBIDO|TRANSF(ERENCIA)?|AGENDADO)\b\.?\s*(PARA|DE|-|:)?\s*/i,
  /^TRANSF(ERENCIA)?\s+(ENVIADA|RECEBIDA|PIX)\b\.?\s*(PARA|DE|-|:)?\s*/i,
  /^COMPRA\s+(NO\s+)?(CARTAO\s+)?(DE\s+)?DEBITO\b\s*(-|:)?\s*/i,
  /^COMPRA\s+(NO\s+)?CARTAO\b\s*(-|:)?\s*/i,
  /^DEB(ITO)?\.?\s+AUTOMATICO\b\s*(-|:)?\s*/i,
  /^PAGAMENTO\s+DE\s+BOLETO\b\s*(-|:)?\s*/i,
  /^PAG(AMENTO|TO)?\s+BOLETO\b\s*(-|:)?\s*/i,
];

/**
 * A descrição legível, só para exibir: sem prefixos de banco, espaços repetidos e pontuação solta
 * no fim. Se a limpeza deixar o texto vazio, devolve o original.
 */
export function limparDescricao(bruta: string): string {
  const original = bruta.replace(/\s+/g, ' ').trim();
  let texto = original;
  for (const prefixo of PREFIXOS) {
    const m = texto
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .match(prefixo);
    if (m) {
      texto = texto.slice(m[0].length);
      break;
    }
  }
  texto = semPontuacaoNoFim(texto).trim();
  return texto === '' ? original : texto;
}

/** Tira espaços e pontuação do fim, num laço (a regex equivalente retrocede de forma quadrática). */
function semPontuacaoNoFim(texto: string): string {
  let fim = texto.length;
  while (fim > 0 && /[\s\-:;,.*]/.test(texto.charAt(fim - 1))) fim--;
  return texto.slice(0, fim);
}

/** Categorias do C6 (coluna "Categoria" da fatura) para as do app. Só as correspondências seguras. */
export const CATEGORIAS_DO_BANCO: Readonly<Record<string, string>> = {
  'SUPERMERCADOS / MERCEARIA / PADARIAS / LOJAS DE CONVENIENCIA': 'Mercado',
  TRANSPORTE: 'Transporte',
  'RELACIONADOS A AUTOMOTIVO': 'Transporte',
  'ASSISTENCIA MEDICA E ODONTOLOGICA': 'Saúde',
  'TV POR ASSINATURA / SERVICOS DE RADIO': 'Assinaturas',
  'RESTAURANTE / LANCHONETE / BAR': 'Restaurantes e delivery',
  'VESTUARIO / ROUPAS': 'Vestuário',
  'ESPECIALIDADE VAREJO': 'Compras',
  'DEPARTAMENTO / DESCONTO': 'Compras',
  ELETRICO: 'Compras',
  'SERVICOS PESSOAIS': 'Cuidados pessoais',
  RECREATIVO: 'Lazer',
  ENTRETENIMENTO: 'Lazer',
  'ARTE / ARTESANATO / PASSATEMPO': 'Lazer',
  EDUCACIONAL: 'Educação',
};

export interface Sugestao {
  readonly categoriaId: number;
  readonly origem: 'regra' | 'banco';
  readonly regraId?: number;
}

export interface ParaCategorizar {
  readonly descricao: string;
  readonly valor: number;
  readonly tipoConta: TipoConta;
  readonly categoriaDoBanco?: string | null;
}

/** As regras da pessoa vêm antes das do sistema; dentro de cada grupo, o padrão mais longo vence. */
export function ordenarRegras(regras: readonly Regra[]): Regra[] {
  return [...regras].sort(
    (a, b) =>
      (a.origem === b.origem ? 0 : a.origem === 'usuario' ? -1 : 1) ||
      b.padrao.length - a.padrao.length ||
      Number(b.direcao !== null) - Number(a.direcao !== null) ||
      Number(b.tipoConta !== null) - Number(a.tipoConta !== null) ||
      a.id - b.id,
  );
}

export function regraCasa(regra: Regra, l: ParaCategorizar): boolean {
  if (regra.direcao === 'saida' && l.valor >= 0) return false;
  if (regra.direcao === 'entrada' && l.valor <= 0) return false;
  if (regra.tipoConta && regra.tipoConta !== l.tipoConta) return false;
  return normalizarTexto(l.descricao).includes(regra.padrao);
}

/** A primeira regra que casar; sem regra, a categoria do banco, se houver correspondência. */
export function sugerirCategoria(
  l: ParaCategorizar,
  regrasOrdenadas: readonly Regra[],
  categoriaPorNome: ReadonlyMap<string, number>,
): Sugestao | undefined {
  const regra = regrasOrdenadas.find((r) => regraCasa(r, l));
  if (regra) return { categoriaId: regra.categoriaId, origem: 'regra', regraId: regra.id };
  if (l.categoriaDoBanco) {
    const nome = CATEGORIAS_DO_BANCO[normalizarTexto(l.categoriaDoBanco)];
    const id = nome ? categoriaPorNome.get(nome) : undefined;
    if (id !== undefined) return { categoriaId: id, origem: 'banco' };
  }
  return undefined;
}

/** Entrada com "ESTORNO" no texto: devolução de uma compra. */
export function ehEstorno(l: ParaCategorizar): boolean {
  return l.valor > 0 && /\bESTORNO\b/.test(normalizarTexto(l.descricao));
}
