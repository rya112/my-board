/** Um banco do finance em memória, sobre o node:sqlite, já migrado (como o app entrega no aparelho). */
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { BancoDoSubprojeto, ExecutorDoSubprojeto, ValorDoBanco } from '@my-board/core';
import { MIGRACOES } from '../../src/migracoes.ts';

export function bancoDeTeste(): { banco: BancoDoSubprojeto; db: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  db.exec('pragma foreign_keys = on');
  for (const [i, sql] of MIGRACOES.entries()) {
    db.exec(sql);
    db.exec(`pragma user_version = ${i + 1}`);
  }
  const executor: ExecutorDoSubprojeto = {
    async executar(sql, params: readonly ValorDoBanco[] = []) {
      return Number(db.prepare(sql).run(...params).changes);
    },
    async consultar<T>(sql: string, params: readonly ValorDoBanco[] = []) {
      return db.prepare(sql).all(...params) as T[];
    },
  };
  let fila: Promise<unknown> = Promise.resolve();
  const banco: BancoDoSubprojeto = {
    ...executor,
    transacao(fn) {
      const r = fila.then(async () => {
        db.exec('begin');
        try {
          const v = await fn(executor);
          db.exec('commit');
          return v;
        } catch (e) {
          db.exec('rollback');
          throw e;
        }
      });
      fila = r.catch(() => undefined);
      return r;
    },
  };
  return { banco, db };
}

/** Os bytes de um extrato fictício de test/fixtures. */
export const amostra = (nome: string) => new Uint8Array(readFileSync(new URL(`../fixtures/${nome}`, import.meta.url)));
