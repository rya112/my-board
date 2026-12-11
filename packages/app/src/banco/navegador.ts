/**
 * Um SQLite dentro da página (sql.js), para os subprojetos no navegador. Só entra no build de
 * desenvolvimento e no de testes (`vite build --mode e2e`): o APK e o build normal não o trazem,
 * e no aparelho o banco é o do plugin (capacitor.ts). Fica só na memória: recarregar a página
 * começa do zero.
 *
 * A versão asm.js, e não a WebAssembly: é JavaScript comum, então a política de segurança da
 * página (sem 'wasm-unsafe-eval') fica igual à do aparelho.
 */
import initSqlJs from 'sql.js/dist/sql-asm.js';
import { type Banco, type Conexao, criarBanco, type Valor } from './banco.ts';
import { migrar } from './migracoes.ts';

export async function abrirBancoNoNavegador(migracoes: readonly string[]): Promise<Banco> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  const conexao: Conexao = {
    async executar(sql, params: readonly Valor[] = []) {
      db.run(sql, [...params]);
      return db.getRowsModified();
    },
    async consultar<T>(sql: string, params: readonly Valor[] = []) {
      const comando = db.prepare(sql);
      try {
        comando.bind([...params]);
        const linhas: T[] = [];
        while (comando.step()) linhas.push(comando.getAsObject() as T);
        return linhas;
      } finally {
        comando.free();
      }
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
  const banco = criarBanco(conexao);
  await banco.script('pragma foreign_keys = on');
  await migrar(banco, migracoes);
  return banco;
}
