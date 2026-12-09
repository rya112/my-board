/**
 * Acesso ao SQLite, igual no aparelho (plugin do Capacitor) e nos testes (node:sqlite).
 *
 * A conexão é uma só e as chamadas são assíncronas: sem cuidado, uma consulta da tela
 * poderia cair no meio da transação de outra ação. Por isso toda operação passa por
 * uma fila, e a transação ocupa a fila do BEGIN ao COMMIT.
 */

export type Valor = string | number | null;

/** O que se pode fazer dentro e fora de uma transação. */
export interface Executor {
  /** INSERT/UPDATE/DELETE; devolve quantas linhas mudaram. */
  executar(sql: string, params?: readonly Valor[]): Promise<number>;
  consultar<T>(sql: string, params?: readonly Valor[]): Promise<T[]>;
  /** Vários comandos de uma vez, sem parâmetros (migrações). */
  script(sql: string): Promise<void>;
}

export interface Banco extends Executor {
  /** Roda `fn` numa transação. Qualquer erro desfaz tudo e é relançado. */
  transacao<T>(fn: (tx: Executor) => Promise<T>): Promise<T>;
}

/** O mínimo que cada driver precisa oferecer. */
export interface Conexao extends Executor {
  iniciar(): Promise<void>;
  confirmar(): Promise<void>;
  desfazer(): Promise<void>;
}

export function criarBanco(conexao: Conexao): Banco {
  let fila: Promise<unknown> = Promise.resolve();

  /** Enfileira `tarefa`: ela só começa quando a anterior terminar, com sucesso ou erro. */
  function naFila<T>(tarefa: () => Promise<T>): Promise<T> {
    const resultado = fila.then(tarefa, tarefa);
    fila = resultado.catch(() => undefined);
    return resultado;
  }

  return {
    executar: (sql, params) => naFila(() => conexao.executar(sql, params)),
    consultar: (sql, params) => naFila(() => conexao.consultar(sql, params)),
    script: (sql) => naFila(() => conexao.script(sql)),
    transacao: (fn) =>
      naFila(async () => {
        await conexao.iniciar();
        try {
          const resultado = await fn(conexao);
          await conexao.confirmar();
          return resultado;
        } catch (erro) {
          await conexao.desfazer();
          throw erro;
        }
      }),
  };
}
