import { describe, expect, it } from 'vitest';
import {
  C6_FATURA,
  decodificarTexto,
  detectarLeiaute,
  dividirCsv,
  ErroCsv,
  lerCsv,
  lerData,
  lerParcela,
  normalizarCabecalho,
} from '../src/csv.ts';
import { amostra } from './apoio/banco.ts';
import { so } from './apoio/so.ts';

const CABECALHO = 'Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)';

describe('fatura do C6 (CSV)', () => {
  const r = lerCsv(amostra('c6-fatura-exemplo.csv'));
  const fatura = so(r.extratos[0]);
  const por = (d: string) =>
    so(
      fatura.lancamentos.find((l) => l.descricao === d),
      d,
    );

  it('reconhece o leiaute pelo cabeçalho, mesmo com BOM', () => {
    expect(r.leiaute.id).toBe('c6-fatura');
    expect(fatura.tipo).toBe('cartao');
    expect(fatura.cobranca).toBe('fatura');
  });

  it('compras viram saídas (negativas); pagamento e estorno viram entradas', () => {
    expect(r.sinalInvertido).toBe(true);
    expect(por('MERCADO EXEMPLO').valor).toBe(-31245);
    expect(por('PAGAMENTO RECEBIDO').valor).toBe(234567);
    expect(por('ESTORNO LOJA EXEMPLO').valor).toBe(5990);
  });

  it('lê data, parcela, cartão, categoria e decimal com ponto, como o C6 real', () => {
    expect(por('LOJA EXEMPLO')).toMatchObject({
      data: '2026-07-08',
      parcela: { atual: 3, total: 10 },
      finalCartao: '1111',
      categoriaDoBanco: 'Departamento / Desconto',
    });
    expect(por('MERCADO EXEMPLO').parcela).toBeUndefined();
    expect(por('RESTAURANTE EXEMPLO').finalCartao).toBe('2222');
    expect(por('HOTEL EXEMPLO; CENTRO').valor).toBe(-145000);
    expect(por('PAGAMENTO RECEBIDO').categoriaDoBanco).toBeUndefined();
  });

  it('guarda o valor em dólar e a cotação da compra internacional', () => {
    expect(por('STREAMING EXEMPLO')).toMatchObject({ valor: -4490, estrangeiro: { valor: -799, moeda: 'USD', cotacao: '5.62' } });
    expect(por('MERCADO EXEMPLO').estrangeiro).toBeUndefined();
  });

  it('mantém compras idênticas no mesmo dia e ignora a data impossível, avisando sem mostrar o conteúdo', () => {
    expect(fatura.lancamentos.filter((l) => l.descricao === 'CAFE EXEMPLO')).toHaveLength(2);
    expect(fatura.lancamentos).toHaveLength(9);
    expect(r.avisos).toEqual(['linha 11: data inválida; ignorada.']);
  });

  it('o período vem das datas dos lançamentos (a parcela traz a data da compra original)', () => {
    expect(fatura.inicio).toBe('2026-07-08');
    expect(fatura.fim).toBe('2026-10-22');
  });
});

describe('sinal dos valores', () => {
  it('no modo auto, não inverte se as compras já vierem negativas', () => {
    const csv = `${CABECALHO}\n01/10/2026;A;1;X;COMPRA 1;;0;0;-10,00\n02/10/2026;A;1;X;COMPRA 2;;0;0;-20,00\n03/10/2026;A;1;X;PAGAMENTO;;0;0;30,00`;
    const r = lerCsv(csv, { ...C6_FATURA, sinal: 'auto' });
    expect(r.sinalInvertido).toBe(false);
    expect(r.extratos[0]?.lancamentos.map((l) => l.valor)).toEqual([-1000, -2000, 3000]);
  });

  it('um leiaute com sinal fixo respeita a configuração', () => {
    const csv = `${CABECALHO}\n01/10/2026;A;1;X;PAGAMENTO;;0;0;30,00`;
    expect(lerCsv(csv, { ...C6_FATURA, sinal: 'saida_negativa' }).extratos[0]?.lancamentos[0]?.valor).toBe(3000);
  });

  it('fatura curta do C6, com mais estornos que compras, continua com o sinal certo', () => {
    const csv = `${CABECALHO}
01/10/2026;A;1;X;COMPRA;;0;0;98.00
02/10/2026;A;1;X;ESTORNO;;0;0;-98.00
03/10/2026;A;1;X;PAGAMENTO;;0;0;-500.00`;
    expect(lerCsv(csv).extratos[0]?.lancamentos.map((l) => l.valor)).toEqual([-9800, 9800, 50000]);
  });
});

describe('CSV desconhecido', () => {
  it('recusa com mensagem clara', () => {
    expect(() => lerCsv('Data,Valor,Historico\n01/10/2026,10.00,X')).toThrow(ErroCsv);
    expect(detectarLeiaute('Data,Valor,Historico')).toBeUndefined();
  });
});

describe('partes do leitor', () => {
  it('dividirCsv lida com aspas, aspas escapadas, quebra de linha dentro de aspas e linhas vazias', () => {
    expect(dividirCsv('a;"b;c";"diz ""oi"""\r\n\r\n"linha\nquebrada";2\n', ';')).toEqual([
      ['a', 'b;c', 'diz "oi"'],
      ['linha\nquebrada', '2'],
    ]);
  });

  it('decodificarTexto: UTF-8 com BOM, UTF-8 sem BOM e Windows-1252', () => {
    const utf8 = new TextEncoder().encode('Descrição');
    expect(decodificarTexto(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]))).toBe('Descrição');
    expect(decodificarTexto(utf8)).toBe('Descrição');
    expect(decodificarTexto(new Uint8Array([...new TextEncoder().encode('Descri'), 0xe7, 0xe3, 0x6f]))).toBe('Descrição');
  });

  it('normalizarCabecalho ignora acento, caixa e espaços extras', () => {
    expect(normalizarCabecalho('  Cotação   (em R$) ')).toBe('cotacao (em r$)');
  });

  it('lerData valida a data', () => {
    expect(lerData('3/1/2026', 'dd/mm/aaaa')).toBe('2026-01-03');
    expect(lerData('31/02/2026', 'dd/mm/aaaa')).toBeUndefined();
    expect(lerData('2026-10-03', 'aaaa-mm-dd')).toBe('2026-10-03');
  });

  it('lerParcela aceita os formatos comuns e recusa os impossíveis', () => {
    expect(lerParcela('3/10')).toEqual({ atual: 3, total: 10 });
    expect(lerParcela('03/10')).toEqual({ atual: 3, total: 10 });
    expect(lerParcela('Parcela 2 de 6')).toEqual({ atual: 2, total: 6 });
    expect(lerParcela('Única')).toBeUndefined();
    expect(lerParcela('')).toBeUndefined();
    expect(lerParcela('11/10')).toBeUndefined();
  });
});
