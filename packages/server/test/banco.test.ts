import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Banco } from '../src/db/cliente.ts';
import { migrar } from '../src/db/migrar.ts';
import { conclusoes, tarefas, xpLancamentos } from '../src/db/schema.ts';
import { type BancoDeTeste, criarBancoDeTeste, SEM_BANCO } from './apoio/banco-teste.ts';

describe.skipIf(SEM_BANCO)('banco (Postgres)', () => {
  let teste: BancoDeTeste;
  let banco: Banco;
  let url: string;

  beforeAll(async () => {
    teste = await criarBancoDeTeste();
    banco = teste.banco;
    url = teste.url;
  });

  afterAll(() => teste?.encerrar());

  it('as migrações são idempotentes', async () => {
    await expect(migrar(url)).resolves.toBeUndefined();
    const tabelas = await banco.sql<{ table_name: string }[]>`
      select table_name from information_schema.tables where table_schema = 'core' order by table_name`;
    expect(tabelas.map((t) => t.table_name)).toEqual([
      'avisos_enviados',
      'capturas',
      'conclusoes',
      'configuracoes',
      'ideias',
      'rotinas',
      'tarefas',
      'xp_lancamentos',
    ]);
  });

  it('cria tarefa com os valores padrão', async () => {
    const [tarefa] = await banco.db.insert(tarefas).values({ titulo: 'Pagar IPVA', prazo: '2026-12-24' }).returning();
    expect(tarefa).toMatchObject({ titulo: 'Pagar IPVA', prazo: '2026-12-24', esforco: 'M', estado: 'aberta', origem: 'manual' });
    expect(tarefa?.criadaEm).toBeInstanceOf(Date);
  });

  it('recusa título vazio', async () => {
    await expect(banco.db.insert(tarefas).values({ titulo: '   ' })).rejects.toThrow();
  });

  it('grava instantes em UTC sem deslocar o horário', async () => {
    const instante = new Date('2026-12-08T10:30:00.000Z');
    const [tarefa] = await banco.db.insert(tarefas).values({ titulo: 'Fuso', criadaEm: instante }).returning();
    expect(tarefa?.criadaEm.toISOString()).toBe('2026-12-08T10:30:00.000Z');
    const [linha] = await banco.sql<{ texto: string }[]>`select criada_em::text as texto from core.tarefas where id = ${tarefa?.id ?? ''}`;
    expect(linha?.texto).toBe('2026-12-08 10:30:00+00');
  });

  describe('livros de eventos só aceitam inserção', () => {
    async function criarConclusaoComXp() {
      const [tarefa] = await banco.db.insert(tarefas).values({ titulo: 'Estudar' }).returning();
      const [conclusao] = await banco.db
        .insert(conclusoes)
        .values({ tarefaId: tarefa?.id ?? '' })
        .returning();
      const [xp] = await banco.db
        .insert(xpLancamentos)
        .values({ conclusaoId: conclusao?.id ?? null, pontos: 10, motivo: 'tarefa M' })
        .returning();
      return { conclusaoId: conclusao?.id ?? '', xpId: xp?.id ?? '' };
    }

    /** Mensagem do Postgres: o Drizzle embrulha o erro original em `cause`. */
    async function erroDoBanco(operacao: PromiseLike<unknown>): Promise<string> {
      try {
        await operacao;
      } catch (e) {
        const erro = e as Error & { cause?: unknown };
        return erro.cause instanceof Error ? erro.cause.message : erro.message;
      }
      throw new Error('a operação deveria ter sido recusada');
    }

    it('conclusões: sem UPDATE, DELETE nem TRUNCATE', async () => {
      const { conclusaoId } = await criarConclusaoComXp();
      const onde = eq(conclusoes.id, conclusaoId);
      expect(await erroDoBanco(banco.db.update(conclusoes).set({ tipo: 'desfeita' }).where(onde))).toMatch(/só aceita inserção/);
      expect(await erroDoBanco(banco.db.delete(conclusoes).where(onde))).toMatch(/só aceita inserção/);
      expect(await erroDoBanco(banco.sql`truncate core.conclusoes cascade`)).toMatch(/só aceita inserção/);
    });

    it('XP: sem UPDATE nem DELETE; estorno é lançamento negativo', async () => {
      const { conclusaoId, xpId } = await criarConclusaoComXp();
      const onde = eq(xpLancamentos.id, xpId);
      expect(await erroDoBanco(banco.db.update(xpLancamentos).set({ pontos: 99 }).where(onde))).toMatch(/só aceita inserção/);
      expect(await erroDoBanco(banco.db.delete(xpLancamentos).where(onde))).toMatch(/só aceita inserção/);
      await expect(banco.db.insert(xpLancamentos).values({ conclusaoId, pontos: -10, motivo: 'estorno' })).resolves.toBeDefined();
    });

    it('XP com zero pontos é recusado', async () => {
      expect(await erroDoBanco(banco.db.insert(xpLancamentos).values({ pontos: 0, motivo: 'nada' }))).toMatch(/xp_pontos_nao_zero/);
    });
  });
});
