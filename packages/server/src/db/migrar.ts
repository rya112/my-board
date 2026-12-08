import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

export const PASTA_MIGRACOES = resolve(import.meta.dirname, '../../drizzle');

/** Aplica as migrações pendentes. O controle fica em drizzle.__drizzle_migrations. */
export async function migrar(url: string): Promise<void> {
  const sql = postgres(url, { max: 1, connection: { TimeZone: 'UTC' }, onnotice: () => {} });
  try {
    await migrate(drizzle(sql), { migrationsFolder: PASTA_MIGRACOES });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

// Uso pela linha de comando: `node src/db/migrar.ts` (serviço `migrate` do compose).
if (import.meta.main) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Defina DATABASE_URL.');
    process.exit(1);
  }
  await migrar(url);
  console.log('Migrações aplicadas.');
}
