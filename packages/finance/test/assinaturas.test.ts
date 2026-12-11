import type { BancoDoSubprojeto } from '@my-board/core';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  type Cobranca,
  chaveDoEstabelecimento,
  desfazerIgnorarAssinatura,
  detectarAssinaturas,
  ignorarAssinatura,
  listarAssinaturas,
  mesmoDiaNoMesSeguinte,
} from '../src/assinaturas.ts';
import { importarArquivo } from '../src/importacao.ts';
import { amostra, bancoDeTeste } from './apoio/banco.ts';

const HOJE = '2026-11-03';
const cobranca = (data: string, valor: number, descricao: string, categoria: string | null = null): Cobranca => ({
  data,
  valor,
  descricao,
  categoria,
});

describe('chaveDoEstabelecimento', () => {
  it('ignora números, códigos, pontuação e prefixos de banco', () => {
    expect(chaveDoEstabelecimento('NETFLIX.COM 0123*45')).toBe('NETFLIX COM');
    expect(chaveDoEstabelecimento('Netflix.com 9876*12')).toBe('NETFLIX COM');
    expect(chaveDoEstabelecimento('COMPRA CARTAO DEBITO ACADEMIA EXEMPLO 10/2026')).toBe('ACADEMIA EXEMPLO');
  });
});

describe('mesmoDiaNoMesSeguinte', () => {
  it('mesmo dia do mês seguinte, ou o último dia se não existir', () => {
    expect(mesmoDiaNoMesSeguinte('2026-10-14')).toBe('2026-11-14');
    expect(mesmoDiaNoMesSeguinte('2026-12-05')).toBe('2027-01-05');
    expect(mesmoDiaNoMesSeguinte('2026-10-31')).toBe('2026-11-30');
    expect(mesmoDiaNoMesSeguinte('2027-01-31')).toBe('2027-02-28');
  });
});

describe('detectarAssinaturas', () => {
  it('encontra a cobrança mensal e prevê a próxima', () => {
    const [s, ...resto] = detectarAssinaturas(
      [
        cobranca('2026-09-14', 3990, 'STREAMING EXEMPLO 001', 'Assinaturas'),
        cobranca('2026-10-14', 3990, 'STREAMING EXEMPLO 002', 'Assinaturas'),
      ],
      HOJE,
    );
    expect(resto).toEqual([]);
    expect(s).toMatchObject({
      chave: 'STREAMING EXEMPLO',
      ultimoValor: 3990,
      cobrancas: 2,
      primeiraData: '2026-09-14',
      ultimaData: '2026-10-14',
      proximaData: '2026-11-14',
      ativa: true,
      categoria: 'Assinaturas',
    });
    expect(s?.valorAnterior).toBeUndefined();
  });

  it('avisa reajuste de preço', () => {
    const [s] = detectarAssinaturas(
      [cobranca('2026-08-10', 4990, 'ACADEMIA'), cobranca('2026-09-10', 4990, 'ACADEMIA'), cobranca('2026-10-10', 5490, 'ACADEMIA')],
      HOJE,
    );
    expect(s).toMatchObject({ ultimoValor: 5490, valorAnterior: 4990, cobrancas: 3 });
  });

  it('sem cobrança há mais de 45 dias: parou', () => {
    const [s] = detectarAssinaturas([cobranca('2026-07-05', 2000, 'REVISTA'), cobranca('2026-08-05', 2000, 'REVISTA')], HOJE);
    expect(s?.ativa).toBe(false);
  });

  it('não confunde com gasto frequente, valores muito diferentes nem intervalos que não são mensais', () => {
    const corrida = ['2026-10-01', '2026-10-03', '2026-10-08', '2026-10-20', '2026-11-01'].map((d) => cobranca(d, 2500, 'CORRIDA APP'));
    const mercado = [cobranca('2026-09-05', 12000, 'MERCADO X'), cobranca('2026-10-05', 35000, 'MERCADO X')];
    const semanal = [cobranca('2026-10-01', 1000, 'FEIRA'), cobranca('2026-10-08', 1000, 'FEIRA'), cobranca('2026-10-15', 1000, 'FEIRA')];
    const anual = [cobranca('2025-10-01', 9900, 'DOMINIO'), cobranca('2026-10-01', 9900, 'DOMINIO')];
    const unica = [cobranca('2026-10-01', 9900, 'LOJA')];
    expect(detectarAssinaturas([...corrida, ...mercado, ...semanal, ...anual, ...unica], HOJE)).toEqual([]);
  });

  it('tolera uma cobrança fora do padrão no meio', () => {
    const lista = [
      cobranca('2026-07-10', 3000, 'SERVICO'),
      cobranca('2026-08-10', 3000, 'SERVICO'),
      cobranca('2026-08-20', 300, 'SERVICO'), // taxa avulsa
      cobranca('2026-09-10', 3000, 'SERVICO'),
      cobranca('2026-10-10', 3000, 'SERVICO'),
    ];
    expect(detectarAssinaturas(lista, HOJE)[0]).toMatchObject({ cobrancas: 4, ultimoValor: 3000 });
  });

  it('ativas primeiro, depois pelo valor', () => {
    const lista = [
      cobranca('2026-09-01', 1000, 'BARATA'),
      cobranca('2026-10-01', 1000, 'BARATA'),
      cobranca('2026-09-02', 9000, 'CARA'),
      cobranca('2026-10-02', 9000, 'CARA'),
      cobranca('2026-06-01', 50000, 'ANTIGA'),
      cobranca('2026-07-01', 50000, 'ANTIGA'),
    ];
    expect(detectarAssinaturas(lista, HOJE).map((s) => s.chave)).toEqual(['CARA', 'BARATA', 'ANTIGA']);
  });
});

describe('conta com extrato ainda não importado', () => {
  const lista: Cobranca[] = ['2026-08-01', '2026-09-01', '2026-10-01'].map((data) => ({
    data,
    valor: 9900,
    descricao: 'ACADEMIA',
    categoria: null,
    conta: 'Conta',
  }));

  it('sem informação do último dia importado: conta a partir de hoje (atrasada)', () => {
    expect(detectarAssinaturas(lista, HOJE)[0]).toMatchObject({ ativa: true, atrasada: true });
  });

  it('extrato só até 31/10: não é atrasada; a cobrança de novembro ainda não foi importada', () => {
    expect(detectarAssinaturas(lista, HOJE, { Conta: '2026-10-31' })[0]).toMatchObject({
      ativa: true,
      atrasada: false,
      proximaData: '2026-11-01',
    });
  });

  it('muito tempo sem importar não faz parecer que parou', () => {
    expect(detectarAssinaturas(lista, '2027-03-01', { Conta: '2026-10-20' })[0]?.ativa).toBe(true);
    expect(detectarAssinaturas(lista, '2027-03-01', { Conta: '2027-02-28' })[0]?.ativa).toBe(false);
  });
});

describe('assinatura em mais de uma conta', () => {
  it('detecta por conta: o mesmo serviço no cartão e na conta não vira “frequente demais”', () => {
    const achadas = detectarAssinaturas(
      [
        { data: '2026-09-14', valor: 3990, descricao: 'STREAMING', categoria: null, conta: 'Cartão' },
        { data: '2026-10-14', valor: 3990, descricao: 'STREAMING', categoria: null, conta: 'Cartão' },
        { data: '2026-10-14', valor: 4490, descricao: 'STREAMING', categoria: null, conta: 'Conta' },
      ],
      HOJE,
    );
    expect(achadas.map((s) => [s.chave, s.conta, s.cobrancas])).toEqual([['STREAMING', 'Cartão', 2]]);
  });
});

describe('assinaturas no banco', () => {
  let banco: BancoDoSubprojeto;

  beforeEach(async () => {
    banco = bancoDeTeste().banco;
    // O cartão fictício tem STREAMING EXEMPLO em 14/09 e 14/10, e parcelas da LOJA EXEMPLO (que não contam).
    await importarArquivo(banco, 'cartao.ofx', amostra('cartao-exemplo.ofx'));
  });

  it('encontra o streaming e ignora as parcelas', async () => {
    const lista = await listarAssinaturas(banco, HOJE);
    expect(lista.ativas.map((s) => [s.chave, s.ultimoValor, s.proximaData])).toEqual([['STREAMING EXEMPLO', 3990, '2026-11-14']]);
    expect(lista.totalMensal).toBe(3990);
    expect(lista.paradas).toEqual([]);
  });

  it('parcela só no texto ("PARC 02/10") também não conta', async () => {
    await banco.executar('update lancamentos set parcela_atual = null, parcela_total = null');
    const lista = await listarAssinaturas(banco, HOJE);
    expect(lista.ativas.map((s) => s.chave)).toEqual(['STREAMING EXEMPLO']);
  });

  it('“não é assinatura” tira da lista, e dá para desfazer', async () => {
    await ignorarAssinatura(banco, 'STREAMING EXEMPLO', 'Streaming exemplo');
    await ignorarAssinatura(banco, 'STREAMING EXEMPLO', 'Streaming exemplo'); // de novo: nada muda
    let lista = await listarAssinaturas(banco, HOJE);
    expect(lista.ativas).toEqual([]);
    expect(lista.ignoradas).toEqual([{ chave: 'STREAMING EXEMPLO', nome: 'Streaming exemplo' }]);
    await desfazerIgnorarAssinatura(banco, 'STREAMING EXEMPLO');
    lista = await listarAssinaturas(banco, HOJE);
    expect(lista.ativas).toHaveLength(1);
    await expect(ignorarAssinatura(banco, 'ab', '')).rejects.toThrow(/inválida/);
  });
});

describe('chaveDoEstabelecimento com entrada hostil (ReDoS)', () => {
  it('uma palavra enorme sem número termina rápido', () => {
    const t0 = performance.now();
    chaveDoEstabelecimento('A'.repeat(200_000));
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});
