import { type Ideia, MAX_TITULO, type RepositorioIdeias } from '@my-board/core';
import type { Banco } from './banco.ts';
import type { Relogio } from './tarefas.ts';

/** Ideias podem ser um pouco mais longas que um título de tarefa. */
export const MAX_IDEIA = MAX_TITULO * 5;

interface Linha {
  id: string;
  texto: string;
  criada_em: string;
}

export function criarRepositorioIdeias(
  banco: Banco,
  relogio: Pick<Relogio, 'agora'>,
  novoId: () => string = () => crypto.randomUUID(),
): RepositorioIdeias {
  return {
    async criar(texto, origem = 'manual') {
      const limpo = texto.trim().replace(/\s+/g, ' ');
      if (!limpo) throw new Error('A ideia não pode ficar vazia.');
      if (limpo.length > MAX_IDEIA) throw new Error(`A ideia passa de ${MAX_IDEIA} caracteres.`);
      const ideia: Ideia = { id: novoId(), texto: limpo, criadaEm: relogio.agora().toISOString() };
      await banco.executar('insert into ideias (id, texto, origem, criada_em) values (?, ?, ?, ?)', [
        ideia.id,
        ideia.texto,
        origem,
        ideia.criadaEm,
      ]);
      return ideia;
    },
    async listar() {
      const linhas = await banco.consultar<Linha>('select id, texto, criada_em from ideias order by criada_em desc, rowid desc');
      return linhas.map((l) => ({ id: l.id, texto: l.texto, criadaEm: l.criada_em }));
    },
    async remover(id) {
      return (await banco.executar('delete from ideias where id = ?', [id])) > 0;
    },
  };
}
