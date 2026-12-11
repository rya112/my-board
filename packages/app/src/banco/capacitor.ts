/**
 * O banco no aparelho, pelo plugin @capacitor-community/sqlite (#35).
 *
 * Sem criptografia própria (SQLCipher) por enquanto: os dados já ficam na área privada
 * do app, que o Android criptografa (file-based encryption), e o backup na nuvem está
 * desligado. A decisão está em docs/arquitetura.md.
 */
import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite';
import { type Banco, type Conexao, criarBanco, type Valor } from './banco.ts';
import { MIGRACOES, migrar } from './migracoes.ts';

export const NOME_BANCO = 'myboard';

function conexaoCapacitor(db: SQLiteDBConnection): Conexao {
  // `transaction: false` em todo comando: as transações são só as nossas (criarBanco).
  return {
    async executar(sql, params: readonly Valor[] = []) {
      const r = await db.run(sql, [...params], false);
      return r.changes?.changes ?? 0;
    },
    async consultar<T>(sql: string, params: readonly Valor[] = []) {
      const r = await db.query(sql, [...params]);
      return (r.values ?? []) as T[];
    },
    async script(sql) {
      await db.execute(sql, false);
    },
    async iniciar() {
      await db.beginTransaction();
    },
    async confirmar() {
      await db.commitTransaction();
    },
    async desfazer() {
      await db.rollbackTransaction();
    },
  };
}

/**
 * Abre (ou reaproveita, se a WebView recarregou) a conexão e aplica as migrações. Cada
 * subprojeto (#18) tem o próprio arquivo, `myboard-<id>`, com as migrações dele.
 */
export async function abrirBancoDoAparelho(nome: string = NOME_BANCO, migracoes: readonly string[] = MIGRACOES): Promise<Banco> {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  const consistente = (await sqlite.checkConnectionsConsistency()).result;
  const existe = (await sqlite.isConnection(nome, false)).result;
  const db =
    consistente && existe
      ? await sqlite.retrieveConnection(nome, false)
      : await sqlite.createConnection(nome, false, 'no-encryption', 1, false);
  if (!(await db.isDBOpen()).result) await db.open();

  const banco = criarBanco(conexaoCapacitor(db));
  await banco.script('pragma foreign_keys = on');
  await migrar(banco, migracoes);
  return banco;
}
