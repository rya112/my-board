/** O mesmo `Banco` do aparelho, sobre o node:sqlite, para testar sem Android. */
import { DatabaseSync } from 'node:sqlite';
import { type Banco, type Conexao, criarBanco } from '../../src/banco/banco.ts';

export function conexaoNode(db: DatabaseSync): Conexao {
  return {
    async executar(sql, params = []) {
      return Number(db.prepare(sql).run(...params).changes);
    },
    async consultar<T>(sql: string, params: readonly (string | number | null)[] = []) {
      return db.prepare(sql).all(...params) as T[];
    },
    async script(sql) {
      db.exec(sql);
    },
    async iniciar() {
      db.exec('begin');
    },
    async confirmar() {
      db.exec('commit');
    },
    async desfazer() {
      db.exec('rollback');
    },
  };
}

/** Banco novo em memória, com as chaves estrangeiras ligadas como no aparelho. */
export function bancoEmMemoria(): { banco: Banco; db: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  db.exec('pragma foreign_keys = on');
  return { banco: criarBanco(conexaoNode(db)), db };
}
