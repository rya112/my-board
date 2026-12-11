import { describe, expect, it } from 'vitest';
import { dataOfx, decodificarOfx, ErroOfx, lerOfx, parcelaDoTexto } from '../src/ofx.ts';
import { amostra } from './apoio/banco.ts';
import { so } from './apoio/so.ts';

describe('lerOfx: extratos fictícios', () => {
  it('lê a conta corrente com todos os lançamentos e o saldo', () => {
    const { extratos, avisos } = lerOfx(amostra('banco-exemplo-corrente.ofx'));
    expect(avisos).toEqual([]);
    expect(extratos).toHaveLength(1);
    const conta = so(extratos[0]);
    expect(conta.tipo).toBe('conta');
    expect(conta.moeda).toBe('BRL');
    expect(conta.lancamentos).toHaveLength(7);
    expect(conta.lancamentos[0]).toMatchObject({
      data: '2026-10-05',
      valor: 850000,
      tipo: 'CREDIT',
      idExterno: 'CC20261005001',
      descricao: 'CREDITO SALARIO EMPRESA EXEMPLO LTDA',
    });
    expect(conta.lancamentos.find((l) => l.descricao.startsWith('PAGAMENTO FATURA'))?.valor).toBe(-234567);
  });

  it('lê o cartão: parcelas, estorno e pagamento recebido', () => {
    const cartao = so(lerOfx(amostra('cartao-exemplo.ofx')).extratos[0]);
    expect(cartao.tipo).toBe('cartao');
    expect(cartao.lancamentos).toHaveLength(8);
    expect(cartao.lancamentos.map((l) => l.descricao)).toContain('LOJA EXEMPLO PARC 03/10');
    expect(cartao.lancamentos.find((l) => l.descricao === 'ESTORNO LOJA EXEMPLO')?.valor).toBe(5990);
    expect(cartao.inicio).toBe('2026-09-01');
    expect(cartao.fim).toBe('2026-10-31');
    expect(cartao.lancamentos.filter((l) => l.parcela).map((l) => l.parcela)).toEqual([
      { atual: 3, total: 10 },
      { atual: 4, total: 10 },
    ]);
  });

  it('os FITIDs são únicos em cada extrato fictício', () => {
    for (const nome of ['banco-exemplo-corrente.ofx', 'cartao-exemplo.ofx', 'ofx2-xml-utf8.ofx', 'sgml-1252-conta-e-cartao.ofx']) {
      const ids = lerOfx(amostra(nome)).extratos.flatMap((e) => e.lancamentos.map((l) => l.idExterno));
      expect(new Set(ids).size, nome).toBe(ids.length);
    }
  });
});

describe('lerOfx: OFX 2 (XML, UTF-8)', () => {
  const { extratos, avisos } = lerOfx(amostra('ofx2-xml-utf8.ofx'));
  const conta = so(extratos[0]);

  it('lê a conta e os acentos', () => {
    expect(avisos).toEqual([]);
    expect(conta.conta).toEqual({ banco: '999', agencia: '0001', numero: '12345-6', tipoNoBanco: 'CHECKING' });
    expect(conta.lancamentos[0]?.descricao).toBe('PADARIA SÃO JOÃO - Compra no débito');
  });

  it('lê o nome dentro de PAYEE, decodifica &amp; e não repete NAME e MEMO iguais', () => {
    expect(conta.lancamentos[1]?.descricao).toBe('LOJA A & B EXEMPLO');
    expect(conta.lancamentos[2]?.descricao).toBe('PIX RECEBIDO');
  });

  it('lê o saldo', () => {
    expect(conta.saldo).toEqual({ valor: 116150, data: '2026-10-31' });
  });
});

describe('lerOfx: OFX 1 (SGML, Windows-1252), conta e cartão no mesmo arquivo', () => {
  const { extratos, avisos } = lerOfx(amostra('sgml-1252-conta-e-cartao.ofx'));
  const [conta, cartao] = extratos.map((e) => so(e));

  it('separa os dois extratos', () => {
    expect(extratos.map((e) => e.tipo)).toEqual(['conta', 'cartao']);
    expect(cartao?.conta.numero).toBe('5555XXXXXXXX0000');
    expect(cartao?.lancamentos[0]?.descricao).toBe('FARMÁCIA EXEMPLO');
  });

  it('acentos em Windows-1252, vírgula decimal e data com hora e fuso', () => {
    expect(conta?.lancamentos[0]).toMatchObject({ data: '2026-10-03', valor: -4590, descricao: 'AÇOUGUE BOA CARNE' });
    expect(conta?.lancamentos[1]).toMatchObject({ valor: -123456, descricao: 'ALUGUEL OUTUBRO' });
    expect(conta?.saldo?.valor).toBe(50000);
  });

  it('ignora o lançamento sem data e avisa', () => {
    expect(conta?.lancamentos).toHaveLength(2);
    expect(avisos).toEqual(['lançamento 3 (FITID S3): sem data válida; ignorado.']);
  });
});

describe('lerOfx: erros', () => {
  it('recusa arquivo que não é OFX', () => {
    expect(() => lerOfx('Data,Valor\n01/10/2026,10.00')).toThrow(ErroOfx);
  });

  it('recusa OFX sem extrato', () => {
    expect(() => lerOfx('<OFX><SIGNONMSGSRSV1><SONRS><STATUS><CODE>0</STATUS></SONRS></SIGNONMSGSRSV1></OFX>')).toThrow(/nenhum extrato/);
  });

  it('informa o erro gerado pelo banco', () => {
    expect(() =>
      lerOfx(
        '<OFX><SIGNONMSGSRSV1><SONRS><STATUS><CODE>15500<SEVERITY>ERROR<MESSAGE>Sessão expirada</STATUS></SONRS></SIGNONMSGSRSV1></OFX>',
      ),
    ).toThrow(/código 15500: Sessão expirada/);
  });

  it('avisa sobre valor inválido sem derrubar o resto', () => {
    const ofx = `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL<BANKACCTFROM><ACCTID>1</BANKACCTFROM><BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261001<TRNAMT>abc<FITID>A</STMTTRN>
      <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261002<TRNAMT>-5.00<FITID>B</STMTTRN>
      </BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    const { extratos, avisos } = lerOfx(ofx);
    expect(extratos[0]?.lancamentos.map((l) => l.idExterno)).toEqual(['B']);
    expect(avisos[0]).toMatch(/FITID A.*valor inválido/);
  });
});

describe('dataOfx', () => {
  it('aceita as variações e recusa datas impossíveis', () => {
    expect(dataOfx('20261005')).toBe('2026-10-05');
    expect(dataOfx('20261005235959.999[-3:BRT]')).toBe('2026-10-05');
    expect(dataOfx('20260230')).toBeUndefined();
    expect(dataOfx('2026')).toBeUndefined();
    expect(dataOfx(undefined)).toBeUndefined();
  });
});

describe('decodificarOfx', () => {
  it('sem cabeçalho, reconhece UTF-8 e cai para Windows-1252', () => {
    expect(decodificarOfx(new TextEncoder().encode('<OFX>São'))).toBe('<OFX>São');
    expect(decodificarOfx(new Uint8Array([...new TextEncoder().encode('<OFX>S'), 0xe3, 0x6f]))).toBe('<OFX>São');
  });
});

describe('parcelaDoTexto', () => {
  it('reconhece PARC e PARCELA, e não confunde com datas', () => {
    expect(parcelaDoTexto('LOJA EXEMPLO PARC 03/10')).toEqual({ atual: 3, total: 10 });
    expect(parcelaDoTexto('LOJA PARCELA 2 DE 6')).toEqual({ atual: 2, total: 6 });
    expect(parcelaDoTexto('Loja parc.4/12')).toEqual({ atual: 4, total: 12 });
    expect(parcelaDoTexto('PAGAMENTO 03/10')).toBeUndefined();
    expect(parcelaDoTexto('PARC 11/10')).toBeUndefined();
  });
});

describe('entradas hostis (ReDoS)', () => {
  it('tag sem fechamento e declaração XML repetida terminam rápido', () => {
    const t0 = performance.now();
    // Pode recusar o arquivo (ErroOfx); o que importa é o tempo.
    const ler = (texto: string) => {
      try {
        lerOfx(new TextEncoder().encode(texto));
      } catch (erro) {
        if (!(erro instanceof ErroOfx)) throw erro;
      }
    };
    ler(`<OFX><${'.'.repeat(100_000)}`);
    ler(`<OFX>${'<a'.repeat(50_000)}`);
    decodificarOfx(new TextEncoder().encode('<?xml'.repeat(20_000)));
    expect(performance.now() - t0).toBeLessThan(1000);
  });

  it('atributos na tag continuam aceitos', () => {
    const texto = decodificarOfx(new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8"?><OFX>'));
    expect(texto).toContain('<OFX>');
  });
});
