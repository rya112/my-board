import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts', 'packages/*/test/**/*.test.ts'],
    // O cache de módulos em disco do Vitest 5 quebrava rodadas locais logo depois de editar
    // arquivos ("Cannot read properties of undefined (reading 'config')"). Sem ele, cada
    // rodada transforma tudo de novo, o que aqui leva poucos segundos.
    fsModuleCache: false,
  },
});
