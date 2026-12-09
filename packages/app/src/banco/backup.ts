import type { ConteudoBackup, LinhaBackup, ValorBackup } from '@my-board/core';
import type { Banco, Executor } from './banco.ts';

/** As tabelas que vão no backup, na ordem de inserção (a de chave estrangeira depois). */
export const TABELAS_BACKUP = ['tarefas', 'conclusoes', 'ideias', 'configuracoes'] as const;

async function versaoDoBanco(ex: Executor): Promise<number> {
  const [linha] = await ex.consultar<{ user_version: number }>('pragma user_version');
  return Number(linha?.user_version ?? 0);
}

/** Todas as linhas das tabelas do backup, como estão no banco. */
export async function exportarBanco(banco: Banco, agora: Date): Promise<ConteudoBackup> {
  // Numa transação: o retrato sai consistente mesmo com a tela gravando ao mesmo tempo.
  return banco.transacao(async (tx) => {
    const tabelas: Record<string, LinhaBackup[]> = {};
    // Nomes de tabela vêm da constante acima, não de entrada externa.
    for (const t of TABELAS_BACKUP) tabelas[t] = await tx.consultar<LinhaBackup>(`select * from ${t} order by rowid`);
    return { app: 'my-board', esquema: await versaoDoBanco(tx), exportadoEm: agora.toISOString(), tabelas };
  });
}

/**
 * Troca todo o conteúdo do banco pelo do backup, numa transação só: se qualquer linha for
 * recusada (coluna desconhecida, CHECK, chave estrangeira), nada muda.
 */
export async function restaurarBanco(banco: Banco, conteudo: ConteudoBackup): Promise<void> {
  await banco.transacao(async (tx) => {
    const versao = await versaoDoBanco(tx);
    if (conteudo.esquema > versao) {
      throw new Error('Este backup foi feito por uma versão mais nova do My Board. Atualize o app para restaurar.');
    }
    if (conteudo.esquema < versao) {
      // Quando uma migração mudar as tabelas, aqui entra a conversão do formato antigo.
      throw new Error(`Este backup usa o banco na versão ${conteudo.esquema}, que este app ainda não sabe converter.`);
    }
    const desconhecidas = Object.keys(conteudo.tabelas).filter((t) => !(TABELAS_BACKUP as readonly string[]).includes(t));
    if (desconhecidas.length > 0) throw new Error(`O backup tem tabelas desconhecidas: ${desconhecidas.join(', ')}.`);

    // Só colunas que existem: os nomes vão no SQL, então vêm do próprio banco.
    const colunas = new Map<string, Set<string>>();
    for (const t of TABELAS_BACKUP) {
      const info = await tx.consultar<{ name: string }>(`pragma table_info(${t})`);
      colunas.set(t, new Set(info.map((c) => c.name)));
    }

    // O livro de conclusões só aceita inserção (gatilhos): sai e volta com o mesmo SQL.
    const gatilhos = await tx.consultar<{ name: string; sql: string }>(
      `select name, sql from sqlite_master where type = 'trigger' and sql is not null order by name`,
    );
    for (const g of gatilhos) await tx.script(`drop trigger "${g.name.replaceAll('"', '""')}"`);

    for (const t of [...TABELAS_BACKUP].reverse()) await tx.executar(`delete from ${t}`);
    for (const t of TABELAS_BACKUP) {
      const validas = colunas.get(t) ?? new Set<string>();
      for (const linha of conteudo.tabelas[t] ?? []) {
        const nomes = Object.keys(linha);
        const estranha = nomes.find((n) => !validas.has(n));
        if (estranha !== undefined) throw new Error(`Coluna desconhecida no backup: ${t}.${estranha}.`);
        if (nomes.length === 0) throw new Error(`Linha vazia no backup: ${t}.`);
        await tx.executar(
          `insert into ${t} (${nomes.map((n) => `"${n}"`).join(', ')}) values (${nomes.map(() => '?').join(', ')})`,
          nomes.map((n) => linha[n] as ValorBackup),
        );
      }
    }

    for (const g of gatilhos) await tx.script(g.sql);
  });
}
