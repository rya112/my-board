import { defineConfig } from 'drizzle-kit';

// Só gera migrações (não conecta no banco). Quem aplica é src/db/migrar.ts.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  schemaFilter: ['core'],
});
