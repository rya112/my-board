import type { Banco } from './banco.ts';
import type { Relogio } from './tarefas.ts';

/** Configurações em JSON, uma linha por chave (tabela `configuracoes`). */
export interface RepositorioConfiguracoes {
  /** `undefined` quando a chave nunca foi gravada. */
  ler(chave: string): Promise<unknown>;
  gravar(chave: string, valor: unknown): Promise<void>;
}

export function criarRepositorioConfiguracoes(banco: Banco, relogio: Pick<Relogio, 'agora'>): RepositorioConfiguracoes {
  return {
    async ler(chave) {
      const [linha] = await banco.consultar<{ valor: string }>('select valor from configuracoes where chave = ?', [chave]);
      if (!linha) return undefined;
      try {
        return JSON.parse(linha.valor) as unknown;
      } catch {
        return undefined;
      }
    },
    async gravar(chave, valor) {
      // "insert or replace" em vez de "on conflict ... do update": funciona também no SQLite
      // antigo do Android 8.
      await banco.executar('insert or replace into configuracoes (chave, valor, atualizada_em) values (?, ?, ?)', [
        chave,
        JSON.stringify(valor),
        relogio.agora().toISOString(),
      ]);
    },
  };
}
