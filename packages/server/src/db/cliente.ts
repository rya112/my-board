import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.ts';

export type Banco = ReturnType<typeof criarBanco>;

/** Conexão com o Postgres. A sessão roda em UTC; o fuso do usuário só entra na exibição. */
export function criarBanco(url: string, opcoes: { maxConexoes?: number } = {}) {
  const sql = postgres(url, {
    max: opcoes.maxConexoes ?? 5,
    connection: { TimeZone: 'UTC' },
    onnotice: () => {},
  });
  const db = drizzle(sql, { schema });
  return {
    db,
    sql,
    /** true se o banco responde. Usado pelo /api/pronto. */
    async pronto(): Promise<boolean> {
      try {
        await sql`select 1`;
        return true;
      } catch {
        return false;
      }
    },
    fechar: () => sql.end({ timeout: 5 }),
  };
}
