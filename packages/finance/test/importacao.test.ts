import { describe, expect, it } from 'vitest';
import { definirCategoria, listarCategorias } from '../src/categorias.ts';
import {
  contarLancamentos,
  ErroImportacao,
  importarArquivo,
  impressoesDigitais,
  lerArquivoDeExtrato,
  listarLancamentos,
  mesDaFatura,
} from '../src/importacao.ts';
import { ehEstorno } from '../src/regras.ts';
import { amostra, bancoDeTeste } from './apoio/banco.ts';
import { so } from './apoio/so.ts';

const latin1 = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');
const deLatin1 = (texto: string) => new Uint8Array(Buffer.from(texto, 'latin1'));
const CABECALHO = 'Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)';
const csv = (...linhas: string[]) => new TextEncoder().encode([CABECALHO, ...linhas].join('\r\n'));

describe('impressões digitais', () => {
  it('ignoram o FITID: o mesmo lançamento com FITIDs diferentes (como no C6) tem a mesma impressão', async () => {
    const l = { data: '2026-10-01', valor: -100, tipo: 'DEBIT', descricao: 'X' };
    expect(await impressoesDigitais([{ ...l, idExterno: '99M9GYC9XQ' }])).toEqual(
      await impressoesDigitais([{ ...l, idExterno: '99M9GTE9F9' }]),
    );
  });

  it('compras idênticas no mesmo arquivo recebem números de ocorrência diferentes', async () => {
    const cafe = { data: '2026-10-22', valor: -950, tipo: 'OTHER', descricao: 'CAFE EXEMPLO' };
    const [a = '', b = ''] = await impressoesDigitais([cafe, { ...cafe }]);
    expect(a).toMatch(/#1$/);
    expect(b).toMatch(/#2$/);
    expect(a.replace(/#\d$/, '')).toBe(b.replace(/#\d$/, ''));
  });

  it('ignoram maiúsculas e espaços na descrição, mas não a parcela', async () => {
    const l = { data: '2026-10-01', valor: -100, tipo: 'OTHER', descricao: 'Loja  Exemplo' };
    expect(await impressoesDigitais([l])).toEqual(await impressoesDigitais([{ ...l, descricao: 'LOJA EXEMPLO' }]));
    expect(await impressoesDigitais([{ ...l, parcela: { atual: 1, total: 3 } }])).not.toEqual(
      await impressoesDigitais([{ ...l, parcela: { atual: 2, total: 3 } }]),
    );
  });

  it('parcela que já está no texto do OFX não muda a impressão; só na coluna do CSV, distingue', async () => {
    const ofx = { data: '2026-10-20', valor: -19990, tipo: 'DEBIT', descricao: 'LOJA EXEMPLO PARC 04/10' };
    expect(await impressoesDigitais([{ ...ofx, parcela: { atual: 4, total: 10 } }])).toEqual(await impressoesDigitais([ofx]));
    const c6 = { data: '2026-09-03', valor: -15000, tipo: 'OTHER', descricao: 'CURSO EXEMPLO' };
    expect(await impressoesDigitais([{ ...c6, parcela: { atual: 1, total: 12 } }])).not.toEqual(
      await impressoesDigitais([{ ...c6, parcela: { atual: 2, total: 12 } }]),
    );
  });

  it('são iguais às do Jatobá (SHA-256 da mesma base), para os lançamentos trazidos de lá barrarem reimportações', async () => {
    // Calculado no Jatobá: fingerprints([{ date: '2026-10-01', amount: -100, type: 'DEBIT', description: 'X' }]).
    const [impressao] = await impressoesDigitais([{ data: '2026-10-01', valor: -100, tipo: 'DEBIT', descricao: 'X' }]);
    const { createHash } = await import('node:crypto');
    expect(impressao).toBe(`h:${createHash('sha256').update('2026-10-01|-100|X||').digest('hex').slice(0, 32)}#1`);
  });
});

describe('lerArquivoDeExtrato', () => {
  it('reconhece OFX e o CSV do C6', () => {
    expect(lerArquivoDeExtrato(amostra('cartao-exemplo.ofx')).origem).toBe('ofx');
    expect(lerArquivoDeExtrato(amostra('c6-fatura-exemplo.csv')).origem).toBe('c6-fatura');
  });

  it('recusa formatos desconhecidos, arquivos vazios e grandes demais com mensagem clara', () => {
    expect(() => lerArquivoDeExtrato(new TextEncoder().encode('Data,Valor\n1,2'))).toThrow(/Formato não reconhecido/);
    expect(() => lerArquivoDeExtrato(new Uint8Array())).toThrow(/vazio/);
    expect(() => lerArquivoDeExtrato(new Uint8Array(11 * 1024 * 1024).fill(32))).toThrow(ErroImportacao);
  });
});

describe('importarArquivo', () => {
  it('importa um OFX e, importado de novo, não duplica nada e avisa', async () => {
    const { banco } = bancoDeTeste();
    const primeira = await importarArquivo(banco, 'cartao.ofx', amostra('cartao-exemplo.ofx'));
    expect(primeira.importadoAntesEm).toBeUndefined();
    expect(primeira.extratos[0]).toMatchObject({ total: 8, novos: 8, repetidos: 0, conta: 'Cartão final 0000' });

    const deNovo = await importarArquivo(banco, 'cartao (1).ofx', amostra('cartao-exemplo.ofx'));
    expect(deNovo.importadoAntesEm).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(deNovo.extratos[0]).toMatchObject({ novos: 0, repetidos: 8, contaId: primeira.extratos[0]?.contaId });
    expect(await contarLancamentos(banco)).toBe(8);
  });

  it('período sobreposto: só os lançamentos novos entram', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(banco, 'parte1.ofx', amostra('cartao-exemplo.ofx'));
    const estendido = latin1(amostra('cartao-exemplo.ofx')).replace(
      '</BANKTRANLIST>',
      '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261105[-3:BRT]<TRNAMT>-12.00<FITID>CT20261105001<MEMO>PADARIA EXEMPLO</STMTTRN>\r\n</BANKTRANLIST>',
    );
    const r = await importarArquivo(banco, 'parte2.ofx', deLatin1(estendido));
    expect(r.importadoAntesEm).toBeUndefined();
    expect(r.extratos[0]).toMatchObject({ total: 9, novos: 1, repetidos: 8 });
  });

  it('CSV sem FITID: reimportar não duplica, e os dois cafés iguais continuam dois', async () => {
    const { banco } = bancoDeTeste();
    const primeira = await importarArquivo(banco, 'fatura.csv', amostra('c6-fatura-exemplo.csv'));
    expect(primeira.extratos[0]).toMatchObject({ total: 9, novos: 9, conta: 'Cartão C6' });
    expect(primeira.avisos).toEqual(['linha 11: data inválida; ignorada.']);
    const deNovo = await importarArquivo(banco, 'fatura-de-novo.csv', amostra('c6-fatura-exemplo.csv'));
    expect(deNovo.extratos[0]).toMatchObject({ novos: 0, repetidos: 9 });
    expect(await banco.consultar(`select count(*) as n from lancamentos where descricao = 'CAFE EXEMPLO'`)).toEqual([{ n: 2 }]);
  });

  it('guarda parcela, cartão, categoria e valor estrangeiro, e só os 4 últimos dígitos da conta', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(banco, 'fatura.csv', amostra('c6-fatura-exemplo.csv'));
    await importarArquivo(banco, 'conta.ofx', amostra('ofx2-xml-utf8.ofx'));
    const [loja] = await banco.consultar(
      `select parcela_atual, parcela_total, final_cartao, categoria_do_banco, valor from lancamentos where descricao = 'LOJA EXEMPLO'`,
    );
    expect(loja).toEqual({
      parcela_atual: 3,
      parcela_total: 10,
      final_cartao: '1111',
      categoria_do_banco: 'Departamento / Desconto',
      valor: -19990,
    });
    const [streaming] = await banco.consultar(
      `select valor_estrangeiro, moeda_estrangeira, cotacao from lancamentos where descricao = 'STREAMING EXEMPLO'`,
    );
    expect(streaming).toEqual({ valor_estrangeiro: -799, moeda_estrangeira: 'USD', cotacao: '5.62' });

    const contas = await banco.consultar<{ final: string | null }>('select * from contas order by id');
    expect(contas.map((c) => c.final)).toEqual([null, '3456']);
    expect(JSON.stringify(contas)).not.toContain('12345-6');
  });

  it('OFX com FITIDs novos a cada exportação (C6): a sobreposição não duplica', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(banco, 'outubro.ofx', amostra('banco-exemplo-corrente.ofx'));
    const reexportado = latin1(amostra('banco-exemplo-corrente.ofx')).replace(/<FITID>CC/g, '<FITID>NOVO');
    const r = await importarArquivo(banco, 'outubro-de-novo.ofx', deLatin1(reexportado));
    expect(r.importadoAntesEm).toBeUndefined();
    expect(r.extratos[0]).toMatchObject({ novos: 0, repetidos: 7 });
  });

  it('conta e cartão no mesmo OFX viram duas contas', async () => {
    const { banco } = bancoDeTeste();
    const r = await importarArquivo(banco, 'dois.ofx', amostra('sgml-1252-conta-e-cartao.ofx'));
    expect(r.extratos.map((e) => e.conta)).toEqual(['Conta final 9999', 'Cartão final 0000']);
    expect(r.extratos.map((e) => e.novos)).toEqual([2, 1]);
  });

  it('lista os lançamentos mais recentes primeiro', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(banco, 'fatura.csv', amostra('c6-fatura-exemplo.csv'));
    const linhas = await listarLancamentos(banco, { limite: 3 });
    expect(linhas[0]).toMatchObject({ data: '2026-10-22', conta: 'Cartão C6', moeda: 'BRL', porFatura: true });
    expect(linhas).toHaveLength(3);
    const loja = (await listarLancamentos(banco)).find((l) => l.descricao === 'LOJA EXEMPLO');
    expect(loja).toMatchObject({ parcela: '3/10', finalCartao: '1111', valor: -19990 });
  });

  it('filtra por mês e por categoria', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(banco, 'conta.ofx', amostra('banco-exemplo-corrente.ofx'));
    expect(await contarLancamentos(banco, { mes: '2026-10-01' })).toBe(7);
    expect(await contarLancamentos(banco, { mes: '2026-11-01' })).toBe(0);
    const semCategoria = await contarLancamentos(banco, { categoria: 'sem' });
    const salario = so((await listarCategorias(banco)).find((c) => c.nome === 'Salário')).id;
    expect(await contarLancamentos(banco, { categoria: salario })).toBe(1);
    expect(semCategoria).toBeGreaterThan(0);
  });

  it('se algo falha no meio, nada da importação fica gravado', async () => {
    const { banco, db } = bancoDeTeste();
    db.exec(
      `create trigger falha before insert on lancamentos when new.descricao = 'POSTO EXEMPLO' begin select raise(abort, 'teste'); end`,
    );
    await expect(importarArquivo(banco, 'cartao.ofx', amostra('cartao-exemplo.ofx'))).rejects.toThrow();
    expect(await contarLancamentos(banco)).toBe(0);
    expect(await banco.consultar('select count(*) as n from importacoes')).toEqual([{ n: 0 }]);
    expect(await banco.consultar('select count(*) as n from contas')).toEqual([{ n: 0 }]);
  });
});

describe('mês de competência', () => {
  const mes = async (banco: ReturnType<typeof bancoDeTeste>['banco'], descricao: string) =>
    (
      await banco.consultar<{ m: string }>('select substr(mes, 1, 7) as m from lancamentos where descricao = ? order by id', [descricao])
    ).map((r) => r.m);

  it('vencimento = último dia de compra + 10 dias, como nos nomes de arquivo do C6', () => {
    expect(mesDaFatura('2026-08-27')).toBe('2026-09-01');
    expect(mesDaFatura('2026-09-27')).toBe('2026-10-01');
    expect(mesDaFatura('2026-10-28')).toBe('2026-11-01');
    expect(mesDaFatura('2026-12-25')).toBe('2027-01-01');
    expect(mesDaFatura('2026-10-15')).toBe('2026-10-01');
  });

  it('fatura do C6: tudo no mês de vencimento, inclusive a parcela com data antiga; conta, no mês da data', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(banco, 'fatura.csv', amostra('c6-fatura-exemplo.csv'));
    await importarArquivo(banco, 'conta.ofx', amostra('banco-exemplo-corrente.ofx'));
    expect(await mes(banco, 'MERCADO EXEMPLO')).toEqual(['2026-11']);
    expect(await mes(banco, 'LOJA EXEMPLO')).toEqual(['2026-11']);
    expect(await mes(banco, 'CREDITO SALARIO EMPRESA EXEMPLO LTDA')).toEqual(['2026-10']);
  });

  it('parcelas com a mesma data em faturas diferentes ficam em meses diferentes', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(
      banco,
      'c6-202610.csv',
      csv('03/09/2026;T;1111;Educacional;CURSO EXEMPLO;1/12;0;0;150.00', '27/09/2026;T;1111;-;OUTRA;Única;0;0;10.00'),
    );
    await importarArquivo(
      banco,
      'c6-202611.csv',
      csv('03/09/2026;T;1111;Educacional;CURSO EXEMPLO;2/12;0;0;150.00', '28/10/2026;T;1111;-;MAIS UMA;Única;0;0;10.00'),
    );
    expect(await mes(banco, 'CURSO EXEMPLO')).toEqual(['2026-10', '2026-11']);
  });

  it('fatura exportada antes de fechar e depois: o que já existia vai para o mês da fatura fechada', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(banco, 'parcial.csv', csv('10/10/2026;T;1111;-;CAFE;Única;0;0;9.50'));
    expect(await mes(banco, 'CAFE')).toEqual(['2026-10']);
    const fechada = await importarArquivo(
      banco,
      'fechada.csv',
      csv('10/10/2026;T;1111;-;CAFE;Única;0;0;9.50', '28/10/2026;T;1111;-;PADARIA;Única;0;0;5.00'),
    );
    expect(fechada.extratos[0]).toMatchObject({ novos: 1, repetidos: 1 });
    expect(await mes(banco, 'CAFE')).toEqual(['2026-11']);
    expect(await mes(banco, 'PADARIA')).toEqual(['2026-11']);
  });
});

describe('estornos', () => {
  const sugestao = async (banco: ReturnType<typeof bancoDeTeste>['banco'], descricao: string) =>
    (
      await banco.consultar<{ nome: string | null; origem: string | null; estorno_de: number | null }>(
        `select c.nome, l.origem_categoria as origem, l.estorno_de from lancamentos l left join categorias c on c.id = l.categoria_id
         where l.descricao = ?`,
        [descricao],
      )
    )[0];

  it('reconhece entrada com ESTORNO no texto', () => {
    expect(ehEstorno({ descricao: 'Estorno compra loja', valor: 100, tipoConta: 'cartao' })).toBe(true);
    expect(ehEstorno({ descricao: 'ESTORNO', valor: -100, tipoConta: 'cartao' })).toBe(false);
    expect(ehEstorno({ descricao: 'ESTORNOS DIVERSOS', valor: 100, tipoConta: 'cartao' })).toBe(false);
  });

  it('no mesmo arquivo, herda a categoria da compra (como a anuidade do C6)', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(
      banco,
      'fatura.csv',
      csv(
        '24/10/2026;T;1111;Departamento / Desconto;LOJA EXEMPLO;10/12;0;0;98.00',
        '24/10/2026;T;1111;-;ESTORNO LOJA EXEMPLO;Única;0;0;-98.00',
      ),
    );
    const estorno = await sugestao(banco, 'ESTORNO LOJA EXEMPLO');
    expect(estorno).toMatchObject({ nome: 'Compras', origem: 'estorno' });
    const [compra] = await banco.consultar<{ id: number }>(`select id from lancamentos where descricao = 'LOJA EXEMPLO'`);
    expect(estorno?.estorno_de).toBe(compra?.id);
  });

  it('em arquivo posterior também acha a compra', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(banco, 'out.csv', csv('05/10/2026;T;1111;Vestuário / Roupas;ROUPA EXEMPLO;Única;0;0;120.00'));
    await importarArquivo(banco, 'nov.csv', csv('02/11/2026;T;1111;-;ESTORNO ROUPA;Única;0;0;-120.00'));
    expect(await sugestao(banco, 'ESTORNO ROUPA')).toMatchObject({ nome: 'Vestuário', origem: 'estorno' });
  });

  it('não casa com valor diferente, fora de 60 dias, nem com pagamento de fatura', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(
      banco,
      'fatura.csv',
      csv(
        '01/07/2026;T;1111;Vestuário / Roupas;ANTIGA;Única;0;0;50.00',
        '20/10/2026;T;1111;Vestuário / Roupas;OUTRO VALOR;Única;0;0;51.00',
        '22/10/2026;T;1111;-;ESTORNO X;Única;0;0;-50.00',
      ),
    );
    expect(await sugestao(banco, 'ESTORNO X')).toMatchObject({ nome: null, origem: null });
  });

  it('a regra da pessoa vence o casamento de estorno', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(
      banco,
      'fatura.csv',
      csv(
        '24/10/2026;T;1111;Departamento / Desconto;LOJA EXEMPLO;Única;0;0;98.00',
        '24/10/2026;T;1111;-;ESTORNO LOJA EXEMPLO;Única;0;0;-98.00',
      ),
    );
    const reembolsos = so((await listarCategorias(banco)).find((c) => c.nome === 'Reembolsos')).id;
    const [estorno] = await banco.consultar<{ id: number }>(`select id from lancamentos where descricao = 'ESTORNO LOJA EXEMPLO'`);
    await definirCategoria(banco, so(estorno).id, reembolsos, { padraoDaRegra: 'ESTORNO LOJA' });
    expect(await sugestao(banco, 'ESTORNO LOJA EXEMPLO')).toMatchObject({ nome: 'Reembolsos', origem: 'manual' });
  });
});
