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
 * Uma conexão do plugin para a página inteira. A conferência de consistência fecha, no lado
 * nativo, toda conexão que este objeto não conhece: feita a cada abertura, com um objeto novo,
 * abrir o banco de um subprojeto fechava o banco principal. Por isso o objeto é um só e a
 * conferência roda uma vez, na primeira abertura (o caso dela é a WebView que recarregou e
 * deixou conexões da página anterior).
 */
let plugin: { sqlite: SQLiteConnection; consistente: Promise<boolean> } | null = null;

function doPlugin() {
  if (!plugin) {
    const sqlite = new SQLiteConnection(CapacitorSQLite);
    plugin = { sqlite, consistente: sqlite.checkConnectionsConsistency().then((r) => r.result ?? false) };
  }
  return plugin;
}

/**
 * Abre (ou reaproveita, se a WebView recarregou) a conexão e aplica as migrações. Cada
 * subprojeto (#18) tem o próprio arquivo, `myboard-<id>`, com as migrações dele.
 */
export async function abrirBancoDoAparelho(nome: string = NOME_BANCO, migracoes: readonly string[] = MIGRACOES): Promise<Banco> {
  const { sqlite, consistente } = doPlugin();
  // Depois da conferência, o lado nativo e este objeto conhecem as mesmas conexões.
  await consistente;
  const existe = (await sqlite.isConnection(nome, false)).result;
  const db = existe ? await sqlite.retrieveConnection(nome, false) : await sqlite.createConnection(nome, false, 'no-encryption', 1, false);
  if (!(await db.isDBOpen()).result) await db.open();

  const banco = criarBanco(conexaoCapacitor(db));
  await banco.script('pragma foreign_keys = on');
  await migrar(banco, migracoes);
  return banco;
}
