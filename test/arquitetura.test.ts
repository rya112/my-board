import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Quem pode depender de quem. `core` não depende de ninguém; um subprojeto
 * não depende de outro; só o `server` monta tudo.
 */
const PERMITIDO: Record<string, readonly string[]> = {
  core: [],
  connectors: ['core'],
  finance: ['core'],
  trip: ['core'],
  miniapp: ['core'],
  server: ['core', 'connectors', 'finance', 'trip'],
};

const RAIZ = resolve(import.meta.dirname, '..');
const PACOTES = join(RAIZ, 'packages');
const pacotes = readdirSync(PACOTES).filter((nome) => statSync(join(PACOTES, nome)).isDirectory());

function arquivosFonte(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === 'node_modules' || e.name === 'dist') return [];
    const caminho = join(dir, e.name);
    if (e.isDirectory()) return arquivosFonte(caminho);
    return /\.(ts|tsx)$/.test(e.name) ? [caminho] : [];
  });
}

function importacoes(arquivo: string): string[] {
  const texto = readFileSync(arquivo, 'utf8');
  return [...texto.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].flatMap((m) => (m[1] ? [m[1]] : []));
}

describe('arquitetura', () => {
  it('todo pacote tem regra de dependência', () => {
    expect([...pacotes].sort()).toEqual(Object.keys(PERMITIDO).sort());
  });

  for (const pacote of pacotes) {
    const permitidos = PERMITIDO[pacote] ?? [];
    const dir = join(PACOTES, pacote);

    it(`${pacote}: package.json só declara pacotes permitidos`, () => {
      const json = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const internos = Object.keys({ ...json.dependencies, ...json.devDependencies })
        .filter((d) => d.startsWith('@my-board/'))
        .map((d) => d.slice('@my-board/'.length));
      expect(internos.filter((d) => !permitidos.includes(d))).toEqual([]);
    });

    it(`${pacote}: o código só importa pacotes permitidos e não sai da própria pasta`, () => {
      const violacoes: string[] = [];
      for (const arquivo of arquivosFonte(dir)) {
        for (const alvo of importacoes(arquivo)) {
          const onde = relative(RAIZ, arquivo).replaceAll('\\', '/');
          if (alvo.startsWith('@my-board/')) {
            const nome = alvo.slice('@my-board/'.length).split('/')[0] ?? '';
            if (!permitidos.includes(nome)) violacoes.push(`${onde} importa ${alvo}`);
          } else if (alvo.startsWith('.') && relative(dir, resolve(arquivo, '..', alvo)).startsWith('..')) {
            violacoes.push(`${onde} importa ${alvo} (fora do pacote)`);
          }
        }
      }
      expect(violacoes).toEqual([]);
    });
  }
});
