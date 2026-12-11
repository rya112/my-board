import type { Centavos } from './dinheiro.ts';

/** O formato comum de um extrato lido, venha de OFX ou de CSV. */

export type TipoConta = 'conta' | 'cartao';

export interface Parcela {
  readonly atual: number;
  readonly total: number;
}

export interface LancamentoLido {
  /** Identificador do banco (FITID no OFX). Só referência: a importação usa a impressão digital. */
  idExterno?: string;
  /** AAAA-MM-DD, como o banco informou (sem converter fuso). */
  data: string;
  /** Saída negativa, entrada positiva. */
  valor: Centavos;
  /** TRNTYPE do OFX (DEBIT, CREDIT…) ou "OTHER". */
  tipo: string;
  /** O texto que a limpeza e as regras usam. */
  descricao: string;
  /** Parcela informada pelo banco, como 3 de 10. */
  parcela?: Parcela;
  /** Últimos dígitos do cartão (titular, adicional ou virtual). */
  finalCartao?: string;
  /** Categoria que o próprio banco sugeriu: só uma dica para as regras. */
  categoriaDoBanco?: string;
  /** Valor original da compra em outra moeda. */
  estrangeiro?: { valor: Centavos; moeda: string; cotacao?: string };
}

export interface Extrato {
  tipo: TipoConta;
  moeda: string;
  conta: { banco?: string; agencia?: string; numero: string; tipoNoBanco?: string };
  /** Período declarado pelo arquivo. Alguns bancos (como o C6) põem a data da exportação. */
  inicio?: string;
  fim?: string;
  saldo?: { valor: Centavos; data?: string };
  /**
   * 'fatura': o arquivo é uma fatura de cartão inteira, e todos os lançamentos entram no mês de
   * vencimento dela. Sem isso, cada lançamento entra no mês da própria data.
   */
  cobranca?: 'fatura';
  lancamentos: LancamentoLido[];
}

export interface Leitura {
  extratos: Extrato[];
  /** Linhas ignoradas e outras observações, sem valores. */
  avisos: string[];
}
