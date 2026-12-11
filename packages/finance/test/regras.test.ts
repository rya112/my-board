import { describe, expect, it } from 'vitest';
import { MIGRACOES } from '../src/migracoes.ts';
import {
  CATEGORIAS_DO_BANCO,
  limparDescricao,
  normalizarTexto,
  ordenarRegras,
  type Regra,
  regraCasa,
  sugerirCategoria,
} from '../src/regras.ts';

describe('normalizarTexto', () => {
  it('maiúsculo, sem acento, espaços simples', () => {
    expect(normalizarTexto('  Farmácia   São João ')).toBe('FARMACIA SAO JOAO');
  });
});

describe('limparDescricao', () => {
  it.each([
    ['PIX ENVIADO TITULAR EXEMPLO', 'TITULAR EXEMPLO'],
    ['PIX RECEBIDO - TITULAR EXEMPLO', 'TITULAR EXEMPLO'],
    ['Pix enviado para Fulano Exemplo', 'Fulano Exemplo'],
    ['COMPRA CARTAO DEBITO SUPERMERCADO EXEMPLO SAO PAULO', 'SUPERMERCADO EXEMPLO SAO PAULO'],
    ['COMPRA NO DÉBITO - PADARIA EXEMPLO', 'PADARIA EXEMPLO'],
    ['DEB AUTOMATICO ENERGIA EXEMPLO', 'ENERGIA EXEMPLO'],
    ['PAGAMENTO DE BOLETO ESCOLA EXEMPLO', 'ESCOLA EXEMPLO'],
    ['UBER *TRIP   ', 'UBER *TRIP'],
    ['LOJA EXEMPLO -', 'LOJA EXEMPLO'],
  ])('%s → %s', (bruta, limpa) => {
    expect(limparDescricao(bruta)).toBe(limpa);
  });

  it('nunca devolve vazio', () => {
    expect(limparDescricao('PIX ENVIADO')).toBe('PIX ENVIADO');
  });
});

describe('regras', () => {
  const regra = (m: Partial<Regra>): Regra => ({
    id: 1,
    padrao: 'X',
    direcao: null,
    tipoConta: null,
    categoriaId: 1,
    origem: 'sistema',
    ...m,
  });

  it('filtra por direção e tipo de conta', () => {
    const fatura = regra({ padrao: 'FATURA', direcao: 'saida', tipoConta: 'conta' });
    expect(regraCasa(fatura, { descricao: 'Pagamento fatura', valor: -100, tipoConta: 'conta' })).toBe(true);
    expect(regraCasa(fatura, { descricao: 'Pagamento fatura', valor: 100, tipoConta: 'conta' })).toBe(false);
    expect(regraCasa(fatura, { descricao: 'Pagamento fatura', valor: -100, tipoConta: 'cartao' })).toBe(false);
  });

  it('compara sem acento e sem diferença de maiúsculas', () => {
    expect(regraCasa(regra({ padrao: 'FARMACIA' }), { descricao: 'farmácia exemplo', valor: -1, tipoConta: 'conta' })).toBe(true);
  });

  it('a regra da pessoa vence a do sistema; depois, a mais específica', () => {
    const ordenadas = ordenarRegras([
      regra({ id: 1, padrao: 'PIX', origem: 'sistema' }),
      regra({ id: 2, padrao: 'PIX ENVIADO MAE', origem: 'sistema' }),
      regra({ id: 3, padrao: 'PIX', origem: 'usuario' }),
    ]);
    expect(ordenadas.map((r) => r.id)).toEqual([3, 2, 1]);
  });

  it('sem regra, usa a categoria do banco; sem correspondência, não sugere', () => {
    const porNome = new Map([['Mercado', 3]]);
    const l = { descricao: 'LOJA', valor: -1, tipoConta: 'cartao' as const };
    expect(
      sugerirCategoria({ ...l, categoriaDoBanco: 'Supermercados / Mercearia / Padarias / Lojas de Conveniência' }, [], porNome),
    ).toEqual({
      categoriaId: 3,
      origem: 'banco',
    });
    expect(sugerirCategoria({ ...l, categoriaDoBanco: 'Seguro' }, [], porNome)).toBeUndefined();
  });

  it('o mapa do C6 aponta para categorias que existem no banco', () => {
    for (const nome of Object.values(CATEGORIAS_DO_BANCO)) expect(MIGRACOES[0]).toContain(`'${nome}'`);
  });
});

describe('limparDescricao com entrada hostil (ReDoS)', () => {
  it('muitos espaços no meio terminam rápido e o fim continua limpo', () => {
    const t0 = performance.now();
    limparDescricao(`A${'\t'.repeat(100_000)}B`);
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(limparDescricao('PADARIA DO ZE - ;.*')).toBe('PADARIA DO ZE');
  });
});
