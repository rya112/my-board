import { type Centavos, paraCentavos } from './dinheiro.ts';
import type { Extrato, LancamentoLido, Leitura, Parcela, TipoConta } from './extrato.ts';

export class ErroCsv extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroCsv';
  }
}

/** UTF-8 (com ou sem BOM) ou, se não for UTF-8 válido, Windows-1252, o padrão do Excel no Brasil. */
export function decodificarTexto(bytes: Uint8Array): string {
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bom ? bytes.subarray(3) : bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Divide em linhas e colunas, com aspas ("a;b", "diz ""oi""") e quebras de linha dentro de aspas. */
export function dividirCsv(texto: string, separador: string): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [];
  let celula = '';
  let entreAspas = false;

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (entreAspas) {
      if (c === '"' && texto[i + 1] === '"') {
        celula += '"';
        i++;
      } else if (c === '"') {
        entreAspas = false;
      } else {
        celula += c;
      }
    } else if (c === '"' && celula === '') {
      entreAspas = true;
    } else if (c === separador) {
      linha.push(celula);
      celula = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(celula);
      linhas.push(linha);
      linha = [];
      celula = '';
    } else {
      celula += c;
    }
  }
  if (celula !== '' || linha.length > 0) {
    linha.push(celula);
    linhas.push(linha);
  }
  return linhas.filter((l) => l.some((c) => c.trim() !== ''));
}

/** "Valor (em R$)" → "valor (em r$)": sem acentos, minúsculo, espaços simples. */
export function normalizarCabecalho(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export type FormatoData = 'dd/mm/aaaa' | 'aaaa-mm-dd';

/** "03/10/2026", "3/10/2026", "2026-10-03" → "2026-10-03". */
export function lerData(bruto: string, formato: FormatoData): string | undefined {
  const valor = bruto.trim();
  const m = formato === 'dd/mm/aaaa' ? valor.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/) : valor.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return undefined;
  const [a = '', me = '', d = ''] = formato === 'dd/mm/aaaa' ? [m[3], m[2], m[1]] : [m[1], m[2], m[3]];
  const data = new Date(Date.UTC(Number(a), Number(me) - 1, Number(d)));
  if (data.getUTCFullYear() !== Number(a) || data.getUTCMonth() !== Number(me) - 1 || data.getUTCDate() !== Number(d)) return undefined;
  return `${a}-${me.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

/** "3/10", "03/10", "3 de 10", "Parcela 3/10" → 3 de 10. "Única", "-" ou vazio → sem parcela. */
export function lerParcela(bruto: string | undefined): Parcela | undefined {
  const m = bruto?.match(/(\d{1,3})\s*(?:\/|de)\s*(\d{1,3})/i);
  if (!m) return undefined;
  const atual = Number(m[1]);
  const total = Number(m[2]);
  if (atual < 1 || total < 2 || atual > total) return undefined;
  return { atual, total };
}

/** Moeda no valor: "R$ 1.234,56", "US$ 10.00", "(12,34)" para negativo. */
function dinheiro(bruto: string): Centavos {
  let valor = bruto.trim().replace(/^(R\$|US\$|\$|€|£)\s*/i, '');
  let negativo = false;
  if (/^\(.*\)$/.test(valor)) {
    negativo = true;
    valor = valor.slice(1, -1);
  }
  const centavos = paraCentavos(valor.replace(/\s/g, ''));
  return negativo ? -centavos : centavos;
}

/**
 * Como ler o CSV de um banco. Os nomes de colunas são comparados sem acento e sem maiúsculas;
 * colunas opcionais que não existirem no arquivo são ignoradas.
 */
export interface LeiauteCsv {
  id: string;
  nome: string;
  tipo: TipoConta;
  moeda: string;
  separador: string;
  formatoData: FormatoData;
  /**
   * Convenção dos valores no arquivo:
   * - 'saida_negativa': já está como o app usa;
   * - 'saida_positiva': compras vêm positivas (comum em faturas) e são invertidas;
   * - 'auto': decide pela maioria (numa fatura, a maioria das linhas é compra).
   */
  sinal: 'saida_negativa' | 'saida_positiva' | 'auto';
  /** 'fatura' quando cada arquivo é uma fatura inteira (ver Extrato.cobranca). */
  cobranca?: 'fatura';
  colunas: {
    data: string;
    descricao: string;
    valor: string;
    parcela?: string;
    finalCartao?: string;
    titular?: string;
    categoriaDoBanco?: string;
    estrangeiro?: { coluna: string; moeda: string };
    cotacao?: string;
  };
}

export const C6_FATURA: LeiauteCsv = {
  id: 'c6-fatura',
  nome: 'Fatura do cartão C6 Bank (CSV)',
  tipo: 'cartao',
  moeda: 'BRL',
  separador: ';',
  formatoData: 'dd/mm/aaaa',
  // Confirmado com faturas reais: compras vêm positivas; pagamentos e estornos, negativos.
  // Fixo (e não 'auto') porque uma fatura curta, com mais estornos que compras, inverteria tudo.
  sinal: 'saida_positiva',
  cobranca: 'fatura',
  colunas: {
    data: 'Data de Compra',
    descricao: 'Descrição',
    valor: 'Valor (em R$)',
    parcela: 'Parcela',
    finalCartao: 'Final do Cartão',
    titular: 'Nome no Cartão',
    categoriaDoBanco: 'Categoria',
    estrangeiro: { coluna: 'Valor (em US$)', moeda: 'USD' },
    cotacao: 'Cotação (em R$)',
  },
};

export const LEIAUTES_CSV: readonly LeiauteCsv[] = [C6_FATURA];

function indiceDaColuna(cabecalho: readonly string[], nome: string): number {
  const procurado = normalizarCabecalho(nome);
  return cabecalho.findIndex((c) => normalizarCabecalho(c) === procurado);
}

/** O leiaute que combina com o cabeçalho: todas as colunas obrigatórias precisam existir. */
export function detectarLeiaute(texto: string, leiautes: readonly LeiauteCsv[] = LEIAUTES_CSV): LeiauteCsv | undefined {
  const primeiraLinha = texto.split(/\r?\n/, 1)[0] ?? '';
  return leiautes.find((l) => {
    const cabecalho = dividirCsv(primeiraLinha, l.separador)[0] ?? [];
    const { data, descricao, valor } = l.colunas;
    return [data, descricao, valor].every((nome) => indiceDaColuna(cabecalho, nome) !== -1);
  });
}

export function lerCsv(entrada: Uint8Array | string, leiaute?: LeiauteCsv): Leitura & { leiaute: LeiauteCsv; sinalInvertido: boolean } {
  const texto = typeof entrada === 'string' ? entrada.replace(/^﻿/, '') : decodificarTexto(entrada);
  const escolhido = leiaute ?? detectarLeiaute(texto);
  if (!escolhido) throw new ErroCsv('Não reconheci este CSV: o cabeçalho não bate com nenhum banco conhecido.');

  const [cabecalho = [], ...linhas] = dividirCsv(texto, escolhido.separador);
  const col = (nome?: string) => (nome ? indiceDaColuna(cabecalho, nome) : -1);
  const c = escolhido.colunas;
  const i = {
    data: col(c.data),
    descricao: col(c.descricao),
    valor: col(c.valor),
    parcela: col(c.parcela),
    finalCartao: col(c.finalCartao),
    categoriaDoBanco: col(c.categoriaDoBanco),
    estrangeiro: col(c.estrangeiro?.coluna),
    cotacao: col(c.cotacao),
  };
  for (const chave of ['data', 'descricao', 'valor'] as const) {
    if (i[chave] === -1) throw new ErroCsv(`Coluna obrigatória não encontrada: "${c[chave]}".`);
  }

  const avisos: string[] = [];
  const lancamentos: LancamentoLido[] = [];
  const ler = (linha: readonly string[], n: number) => (n >= 0 ? (linha[n] ?? '').trim() : '');

  for (const [n, linha] of linhas.entries()) {
    const numero = n + 2; // a linha 1 é o cabeçalho
    const data = lerData(ler(linha, i.data), escolhido.formatoData);
    if (!data) {
      avisos.push(`linha ${numero}: data inválida; ignorada.`);
      continue;
    }
    let valor: Centavos;
    try {
      valor = dinheiro(ler(linha, i.valor));
    } catch {
      avisos.push(`linha ${numero}: valor inválido; ignorada.`);
      continue;
    }

    const lancamento: LancamentoLido = { data, valor, tipo: 'OTHER', descricao: ler(linha, i.descricao).replace(/\s+/g, ' ') };
    const parcela = lerParcela(ler(linha, i.parcela));
    if (parcela) lancamento.parcela = parcela;
    const cartao = ler(linha, i.finalCartao).replace(/\D/g, '');
    if (cartao) lancamento.finalCartao = cartao.slice(-4);
    const categoria = ler(linha, i.categoriaDoBanco);
    if (categoria && categoria !== '-') lancamento.categoriaDoBanco = categoria;
    if (i.estrangeiro >= 0 && c.estrangeiro) {
      try {
        const estrangeiro = dinheiro(ler(linha, i.estrangeiro));
        const cotacao = ler(linha, i.cotacao);
        if (estrangeiro !== 0) lancamento.estrangeiro = { valor: estrangeiro, moeda: c.estrangeiro.moeda, ...(cotacao ? { cotacao } : {}) };
      } catch {
        // valor estrangeiro vazio ou ilegível: fica só o valor em reais
      }
    }
    lancamentos.push(lancamento);
  }

  let inverter = escolhido.sinal === 'saida_positiva';
  if (escolhido.sinal === 'auto') {
    const positivos = lancamentos.filter((l) => l.valor > 0).length;
    const negativos = lancamentos.filter((l) => l.valor < 0).length;
    inverter = positivos > negativos;
  }
  if (inverter) {
    for (const l of lancamentos) {
      l.valor = -l.valor || 0;
      if (l.estrangeiro) l.estrangeiro.valor = -l.estrangeiro.valor || 0;
    }
  }

  const datas = lancamentos.map((l) => l.data).sort();
  const [inicio] = datas;
  const fim = datas.at(-1);
  const extrato: Extrato = {
    tipo: escolhido.tipo,
    moeda: escolhido.moeda,
    conta: { numero: escolhido.id },
    ...(inicio ? { inicio } : {}),
    ...(fim ? { fim } : {}),
    ...(escolhido.cobranca ? { cobranca: escolhido.cobranca } : {}),
    lancamentos,
  };
  return { extratos: [extrato], avisos, leiaute: escolhido, sinalInvertido: inverter };
}
