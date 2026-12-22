import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Who may depend on whom: `core` depends on nothing, and `app` only on `core`. */
const ALLOWED: Record<string, readonly string[]> = {
  core: [],
  app: ['core'],
};

const ROOT = resolve(import.meta.dirname, '..');
const PACKAGES = join(ROOT, 'packages');
const packages = readdirSync(PACKAGES).filter((name) => statSync(join(PACKAGES, name)).isDirectory());

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === 'node_modules' || e.name === 'dist') return [];
    const path = join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(e.name) ? [path] : [];
  });
}

function importsOf(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].flatMap((m) => (m[1] ? [m[1]] : []));
}

describe('architecture', () => {
  it('every package has a dependency rule', () => {
    expect(packages.filter((p) => !(p in ALLOWED))).toEqual([]);
    expect(packages).toContain('core');
    expect(packages).toContain('app');
  });

  for (const pkg of packages) {
    const allowed = ALLOWED[pkg] ?? [];
    const dir = join(PACKAGES, pkg);

    it(`${pkg}: package.json only declares allowed packages`, () => {
      const json = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const internal = Object.keys({ ...json.dependencies, ...json.devDependencies })
        .filter((d) => d.startsWith('@my-board/'))
        .map((d) => d.slice('@my-board/'.length));
      expect(internal.filter((d) => !allowed.includes(d))).toEqual([]);
    });

    it(`${pkg}: the code only imports allowed packages and stays inside its own folder`, () => {
      const violations: string[] = [];
      for (const file of sourceFiles(dir)) {
        for (const target of importsOf(file)) {
          const where = relative(ROOT, file).replaceAll('\\', '/');
          if (target.startsWith('@my-board/')) {
            const name = target.slice('@my-board/'.length).split('/')[0] ?? '';
            if (!allowed.includes(name)) violations.push(`${where} imports ${target}`);
          } else if (target.startsWith('.') && relative(dir, resolve(file, '..', target)).startsWith('..')) {
            violations.push(`${where} imports ${target} (outside the package)`);
          }
        }
      }
      expect(violations).toEqual([]);
    });
  }
});
