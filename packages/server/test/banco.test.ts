import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Banco, criarBanco } from '../src/db/cliente.ts';
import { migrar } from '../src/db/migrar.ts';
import { conclusoes, tarefas, xpLancamentos } from '../src/db/schema.ts';

/**
 * Testes de integração com Postgres de verdade. Cada execução cria um banco
 * descartável a partir de TEST_DATABASE_URL e o apaga no fim.
 * Sem a variável, os testes são pulados; no CI, MYBOARD_REQUIRE_DB=1 obriga a rodar.
 */
const urlAdmin = process.env.TEST_DATABASE_URL;
if (!urlAdmin && process.env.MYBOARD_REQUIRE_DB === '1') {
  throw new Error('MYBOARD_REQUIRE_DB=1, mas TEST_DATABASE_URL não está definida.');
}

describe.skipIf(!urlAdmin)('banco (Postgres)', () => {
  const nomeBanco = `myboard_teste_${randomUUID().replaceAll('-', '')}`;
  let admin: postgres.Sql;
  let url: string;
  let banco: Banco;

  beforeAll(async () => {
    admin = postgres(urlAdmin ?? '', { max: 1, onnotice: () => {} });
    await admin.unsafe(`create database ${nomeBanco}`);
    const u = new URL(urlAdmin ?? '');
    u.pathname = `/${nomeBanco}`;
    url = u.toString();
    await migrar(url);
    banco = criarBanco(url, { maxConexoes: 2 });
  });

  afterAll(async () => {
    await banco?.fechar();
    await admin?.unsafe(`drop database if exists ${nomeBanco} with (force)`);
    await admin?.end({ timeout: 5 });
  });

  it('as migrações são idempotentes', async () => {
    await expect(migrar(url)).resolves.toBeUndefined();
    const tabelas = await banco.sql<{ table_name: string }[]>`
      select table_name from information_schema.tables where table_schema = 'core' order by table_name`;
    expect(tabelas.map((t) => t.table_name)).toEqual(['conclusoes', 'configuracoes', 'rotinas', 'tarefas', 'xp_lancamentos']);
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
