/** Valores monetários sempre na menor unidade da moeda (centavos), como inteiros. */
export type Centavos = number;

/**
 * Converte um valor em texto para centavos. Aceita o formato do OFX ("-123.45") e o brasileiro
 * ("1.234,56"). Com mais de duas casas depois do último separador, ele é separador de milhar
 * ("1.234" = mil duzentos e trinta e quatro).
 */
export function paraCentavos(bruto: string): Centavos {
  const valor = bruto.trim().replace(/\s/g, '');
  if (!/^[-+]?[\d.,]+$/.test(valor) || !/\d/.test(valor)) throw new Error(`Valor inválido: "${bruto}"`);

  const negativo = valor.startsWith('-');
  const semSinal = valor.replace(/^[-+]/, '');
  const ultimoSeparador = Math.max(semSinal.lastIndexOf(','), semSinal.lastIndexOf('.'));

  let inteira = ultimoSeparador === -1 ? semSinal : semSinal.slice(0, ultimoSeparador);
  let fracao = ultimoSeparador === -1 ? '' : semSinal.slice(ultimoSeparador + 1);
  inteira = inteira.replace(/[.,]/g, '');

  if (fracao.length > 2) {
    inteira += fracao;
    fracao = '';
  }

  const centavos = Number(inteira || '0') * 100 + Number(`${fracao}00`.slice(0, 2));
  if (!Number.isSafeInteger(centavos)) throw new Error(`Valor fora do limite: "${bruto}"`);
  return negativo && centavos !== 0 ? -centavos : centavos;
}

/** Casas decimais da moeda: 2 para BRL e USD, 0 para CLP e JPY. */
export function casasDaMoeda(moeda: string): number {
  return new Intl.NumberFormat('en', { style: 'currency', currency: moeda }).resolvedOptions().maximumFractionDigits ?? 2;
}

/** "R$ 1.234,56" a partir da menor unidade da moeda (centavos no BRL, pesos no CLP). */
export function formatarDinheiro(centavos: Centavos, moeda = 'BRL', idioma = 'pt-BR'): string {
  return new Intl.NumberFormat(idioma, { style: 'currency', currency: moeda }).format(centavos / 10 ** casasDaMoeda(moeda));
}
