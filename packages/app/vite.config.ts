import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

/**
 * Qual build está instalado, para conferir no rodapé: "v1.2.0" nas versões publicadas,
 * "PR #45 · 0ac8aea" no CI, "local" fora dele.
 */
function identificacao(): string {
  const versao = process.env.MYBOARD_VERSAO;
  if (versao) return `v${versao}`;
  const commit = process.env.MYBOARD_COMMIT?.slice(0, 7);
  if (!commit) return 'local';
  const pr = process.env.MYBOARD_PR;
  return pr ? `PR #${pr} · ${commit}` : commit;
}

export default defineConfig({
  plugins: [preact()],
  define: { __BUILD__: JSON.stringify(identificacao()) },
  base: './',
  build: { outDir: 'dist', emptyOutDir: true },
});
