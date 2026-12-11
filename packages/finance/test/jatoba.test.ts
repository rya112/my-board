import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { importarArquivo } from '../src/importacao.ts';
import { ErroConferencia, ErroJatoba, lerExportacaoDoJatoba, trazerDoJatoba } from '../src/jatoba.ts';
import { amostra, bancoDeTeste } from './apoio/banco.ts';

/**
 * A exportação de exemplo foi gerada pelo próprio Jatobá (migrações, importação dos extratos fictícios
 * de test/fixtures, metas e ajustes), num Postgres em memória, com scripts/exportar-jatoba.sql. Lá, os
 * totais da conferência bateram com o monthSummary do Jatobá.
 */
const TEXTO = readFileSync(new URL('./fixtures/jatoba-exportacao.json', import.meta.url), 'utf8');
const EXTRATOS = [
  'banco-exemplo-corrente.ofx',
  'cartao-exemplo.ofx',
  'sgml-1252-conta-e-cartao.ofx',
  'ofx2-xml-utf8.ofx',
  'c6-fatura-exemplo.csv',
];

const com = (mudar: (dados: Record<string, unknown>) => void) => {
  const dados = JSON.parse(TEXTO) as Record<string, unknown>;
  mudar(dados);
  return JSON.stringify(dados);
};

describe('trazer do Jatobá', () => {
  it('grava tudo e os totais de cada mês batem com os do Jatobá', async () => {
    const { banco } = bancoDeTeste();
    const r = await trazerDoJatoba(banco, lerExportacaoDoJatoba(TEXTO));
    expect(r).toMatchObject({ contas: 6, lancamentos: 30, metas: 2, regras: 1 });
    expect(r.meses.map((m) => m.mes)).toEqual(['2026-09-01', '2026-10-01', '2026-11-01']);
    expect(r.meses.every((m) => m.bate)).toBe(true);

    const [lazer] = await banco.consultar<{ apelidos: string }>(`select apelidos from categorias where nome = 'Lazer e cultura'`);
    expect(JSON.parse(lazer?.apelidos ?? '[]')).toContain('Lazer');
    const [conta] = await banco.consultar<{ nome: string }>('select nome from contas where id = 1');
    expect(conta?.nome).toBe('Conta do dia a dia');
    const refs = await banco.consultar<{ n: number }>(
      'select count(*) as n from lancamentos where duplicado_de is not null or estorno_de is not null',
    );
    expect(refs[0]?.n).toBe(2);
  });

  it('depois, os mesmos extratos importados no app não duplicam nada (mesma conta e impressão digital)', async () => {
    const { banco } = bancoDeTeste();
    await trazerDoJatoba(banco, lerExportacaoDoJatoba(TEXTO));
    for (const f of EXTRATOS) {
      const r = await importarArquivo(banco, f, amostra(f));
      for (const x of r.extratos) expect(x.novos, `${f} ${x.conta}`).toBe(0);
    }
    const [contas] = await banco.consultar<{ n: number }>('select count(*) as n from contas');
    expect(contas?.n).toBe(6);
  });

  it('substitui o que já estava no finance', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(banco, 'cartao-exemplo.ofx', amostra('cartao-exemplo.ofx'));
    await banco.executar(`insert into metas (nome, alvo) values ('Antiga', 100)`);
    await trazerDoJatoba(banco, lerExportacaoDoJatoba(TEXTO));
    const [l] = await banco.consultar<{ n: number }>('select count(*) as n from lancamentos');
    expect(l?.n).toBe(30);
    const metas = await banco.consultar<{ nome: string }>('select nome from metas order by id');
    expect(metas.map((m) => m.nome)).toEqual(['Reserva', 'Viagem']);
  });

  it('se um total não bate, desfaz tudo e mostra o mês', async () => {
    const { banco } = bancoDeTeste();
    await importarArquivo(banco, 'cartao-exemplo.ofx', amostra('cartao-exemplo.ofx'));
    const texto = com((d) => {
      const c = d.conferencia as { mes: string; despesas: number }[];
      const outubro = c.find((x) => x.mes === '2026-10-01');
      if (outubro) outubro.despesas += 1;
    });
    const erro = await trazerDoJatoba(banco, lerExportacaoDoJatoba(texto)).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroConferencia);
    const meses = (erro as ErroConferencia).meses;
    expect(meses.filter((m) => !m.bate).map((m) => m.mes)).toEqual(['2026-10-01']);
    expect((erro as Error).message).toMatch(/1 mês não bateu/);
    const [l] = await banco.consultar<{ n: number }>('select count(*) as n from lancamentos');
    expect(l?.n).toBe(8);
  });

  it('um mês com lançamentos que o Jatobá não listou também é diferença', async () => {
    const { banco } = bancoDeTeste();
    const texto = com((d) => {
      d.conferencia = (d.conferencia as { mes: string }[]).filter((x) => x.mes !== '2026-09-01');
    });
    const erro = await trazerDoJatoba(banco, lerExportacaoDoJatoba(texto)).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroConferencia);
    expect((erro as ErroConferencia).meses.find((m) => m.mes === '2026-09-01')?.bate).toBe(false);
  });

  it('recusa referência para linha que não veio, sem gravar nada', async () => {
    const { banco } = bancoDeTeste();
    const texto = com((d) => {
      const t = d.tabelas as { movimentos_meta: { meta_id: number }[] };
      const m = t.movimentos_meta[0];
      if (m) m.meta_id = 999;
    });
    await expect(trazerDoJatoba(banco, lerExportacaoDoJatoba(texto))).rejects.toThrow();
    const [l] = await banco.consultar<{ n: number }>('select count(*) as n from lancamentos');
    expect(l?.n).toBe(0);
  });
});

describe('lerExportacaoDoJatoba', () => {
  it('recusa o que não é a exportação', () => {
    expect(() => lerExportacaoDoJatoba('não é json')).toThrow(ErroJatoba);
    expect(() => lerExportacaoDoJatoba('{"formato":"outro"}')).toThrow(/não é a exportação/);
    expect(() => lerExportacaoDoJatoba(com((d) => (d.versao = 2)))).toThrow(/versão/);
  });

  it('recusa coluna, tabela ou valor desconhecido', () => {
    const coluna = com((d) => {
      const t = d.tabelas as { contas: Record<string, unknown>[] };
      const c = t.contas[0];
      if (c) c.senha = 'x';
    });
    expect(() => lerExportacaoDoJatoba(coluna)).toThrow(/contas\.senha/);
    expect(() => lerExportacaoDoJatoba(com((d) => ((d.tabelas as Record<string, unknown>).sessoes = [])))).toThrow(/sessoes/);
    const valor = com((d) => {
      const t = d.tabelas as { contas: Record<string, unknown>[] };
      const c = t.contas[0];
      if (c) c.nome = { x: 1 };
    });
    expect(() => lerExportacaoDoJatoba(valor)).toThrow(/Valor inválido/);
    expect(() => lerExportacaoDoJatoba(com((d) => (d.conferencia = [{ mes: '2026-10' }])))).toThrow(/totais/);
  });
});
