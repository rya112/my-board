import type { BlocoBackup, ConteudoBackup, LinhaBackup, ValorBackup } from '@my-board/core';
import type { Banco, Executor } from './banco.ts';
import { type Conversoes, converterBackup } from './migracoes.ts';

/** As tabelas que vão no backup, na ordem de inserção (a de chave estrangeira depois). */
export const TABELAS_BACKUP = ['tarefas', 'conclusoes', 'xp_lancamentos', 'semanas', 'ideias', 'configuracoes'] as const;

async function versaoDoBanco(ex: Executor): Promise<number> {
  const [linha] = await ex.consultar<{ user_version: number }>('pragma user_version');
  return Number(linha?.user_version ?? 0);
}

/** As linhas de `tabelas`, como estão no banco, com a versão dele. Chame dentro de uma transação. */
export async function exportarTabelas(tx: Executor, tabelas: readonly string[]): Promise<BlocoBackup> {
  const linhas: Record<string, LinhaBackup[]> = {};
  // Nomes de tabela vêm de constantes do código (conferidas em problemasDoModulo), não de entrada externa.
  for (const t of tabelas) linhas[t] = await tx.consultar<LinhaBackup>(`select * from ${t} order by rowid`);
  return { esquema: await versaoDoBanco(tx), tabelas: linhas };
}

/** Todas as linhas das tabelas do backup, como estão no banco. */
export async function exportarBanco(banco: Banco, agora: Date): Promise<ConteudoBackup> {
  // Numa transação: o retrato sai consistente mesmo com a tela gravando ao mesmo tempo.
  return banco.transacao(async (tx) => {
    const { esquema, tabelas } = await exportarTabelas(tx, TABELAS_BACKUP);
    return { app: 'my-board', esquema, exportadoEm: agora.toISOString(), tabelas };
  });
}

/**
 * Troca o conteúdo de `tabelas` pelo do bloco, dentro da transação `tx`: se qualquer linha for
 * recusada (coluna desconhecida, CHECK, chave estrangeira), o erro desfaz a transação inteira.
 */
export async function restaurarTabelas(
  tx: Executor,
  tabelas: readonly string[],
  original: BlocoBackup,
  conversoes?: Conversoes,
): Promise<void> {
  // Backup de uma versão anterior: convertido para a atual antes de entrar.
  const bloco = converterBackup(original, await versaoDoBanco(tx), conversoes);
  const desconhecidas = Object.keys(bloco.tabelas).filter((t) => !tabelas.includes(t));
  if (desconhecidas.length > 0) throw new Error(`O backup tem tabelas desconhecidas: ${desconhecidas.join(', ')}.`);

  // Só colunas que existem: os nomes vão no SQL, então vêm do próprio banco.
  const colunas = new Map<string, Set<string>>();
  for (const t of tabelas) {
    const info = await tx.consultar<{ name: string }>(`pragma table_info(${t})`);
    colunas.set(t, new Set(info.map((c) => c.name)));
  }

  // Livros que só aceitam inserção (gatilhos): saem e voltam com o mesmo SQL.
  const gatilhos = await tx.consultar<{ name: string; sql: string }>(
    `select name, sql from sqlite_master where type = 'trigger' and sql is not null order by name`,
  );
  for (const g of gatilhos) await tx.script(`drop trigger "${g.name.replaceAll('"', '""')}"`);

  // Chaves estrangeiras conferidas só no COMMIT: uma linha pode apontar para outra que vem depois
  // (no finance, um lançamento para o duplicado ou a compra estornada). Uma referência quebrada
  // ainda recusa o backup inteiro, só que no fim. O pragma vale até o fim desta transação.
  await tx.script('pragma defer_foreign_keys = on');
  for (const t of [...tabelas].reverse()) await tx.executar(`delete from ${t}`);
  for (const t of tabelas) {
    const validas = colunas.get(t) ?? new Set<string>();
    for (const linha of bloco.tabelas[t] ?? []) {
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
}

/** Troca todo o conteúdo do banco pelo do backup, numa transação só: se algo for recusado, nada muda. */
export async function restaurarBanco(banco: Banco, conteudo: ConteudoBackup): Promise<void> {
  await restaurarComSubprojetos(banco, conteudo, new Map());
}

/** O banco de um subprojeto e as tabelas dele no backup. */
export interface BancoDeSubprojeto {
  readonly banco: Banco;
  readonly tabelas: readonly string[];
  readonly conversoes?: Conversoes;
}

/** O backup com um bloco por subprojeto de `subprojetos` (os ligados). */
export async function exportarComSubprojetos(
  banco: Banco,
  agora: Date,
  subprojetos: ReadonlyMap<string, BancoDeSubprojeto>,
): Promise<ConteudoBackup> {
  const principal = await exportarBanco(banco, agora);
  if (subprojetos.size === 0) return principal;
  const blocos: Record<string, BlocoBackup> = {};
  for (const [id, s] of subprojetos) blocos[id] = await s.banco.transacao((tx) => exportarTabelas(tx, s.tabelas));
  return { ...principal, subprojetos: blocos };
}

/**
 * Restaura o banco principal e um banco por bloco de subprojeto do backup. As transações ficam
 * uma dentro da outra (a do principal por fora): um erro em qualquer bloco desfaz todas. Os
 * subprojetos sem bloco no backup ficam como estão.
 *
 * Limite: cada arquivo confirma a sua transação, da mais interna para a de fora. Se o próprio
 * COMMIT do banco principal falhar depois do de um subprojeto, os dois ficam diferentes.
 */
export async function restaurarComSubprojetos(
  banco: Banco,
  conteudo: ConteudoBackup,
  subprojetos: ReadonlyMap<string, BancoDeSubprojeto>,
): Promise<void> {
  const blocos = Object.entries(conteudo.subprojetos ?? {});
  const semApp = blocos.filter(([id]) => !subprojetos.has(id)).map(([id]) => id);
  if (semApp.length > 0) {
    throw new Error(`Este backup tem dados de um subprojeto que este app não tem (${semApp.join(', ')}). Atualize o app.`);
  }

  async function emCadeia(i: number): Promise<void> {
    const atual = blocos[i];
    if (!atual) return;
    const [id, bloco] = atual;
    const s = subprojetos.get(id);
    if (!s) return;
    await s.banco.transacao(async (tx) => {
      await restaurarTabelas(tx, s.tabelas, bloco, s.conversoes);
      await emCadeia(i + 1);
    });
  }

  await banco.transacao(async (tx) => {
    await restaurarTabelas(tx, TABELAS_BACKUP, { esquema: conteudo.esquema, tabelas: conteudo.tabelas });
    await emCadeia(0);
  });
}
