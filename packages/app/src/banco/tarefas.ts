import { dataValida, type Esforco, MAX_TITULO, type RepositorioTarefas, type TarefaResumo } from '@my-board/core';
import type { Banco, Executor } from './banco.ts';

/** De onde vêm o instante e o dia de hoje (no fuso do aparelho). Nos testes, um relógio fixo. */
export interface Relogio {
  agora(): Date;
  dia(): string;
}

const RESUMO = 'id, titulo, esforco, prazo';

interface Linha {
  id: string;
  titulo: string;
  esforco: Esforco;
  prazo: string | null;
}

const resumo = (l: Linha): TarefaResumo => ({ id: l.id, titulo: l.titulo, esforco: l.esforco, prazo: l.prazo });

function tituloValido(titulo: string): string {
  const limpo = titulo.trim();
  if (!limpo) throw new Error('O título não pode ficar vazio.');
  if (limpo.length > MAX_TITULO) throw new Error(`O título passa de ${MAX_TITULO} caracteres.`);
  return limpo;
}

function prazoValido(prazo: string | null): string | null {
  if (prazo !== null && !dataValida(prazo)) throw new Error(`Data inválida: ${prazo}`);
  return prazo;
}

export function criarRepositorioTarefas(
  banco: Banco,
  relogio: Relogio,
  novoId: () => string = () => crypto.randomUUID(),
): RepositorioTarefas {
  /** Muda uma tarefa aberta e devolve como ficou; `null` se ela não estava aberta. */
  async function mudarAberta(tx: Executor, id: string, sets: string, params: readonly (string | null)[]) {
    const mudou = await tx.executar(`update tarefas set ${sets}, atualizada_em = ? where id = ? and estado = 'aberta'`, [
      ...params,
      relogio.agora().toISOString(),
      id,
    ]);
    if (mudou === 0) return null;
    const [linha] = await tx.consultar<Linha>(`select ${RESUMO} from tarefas where id = ?`, [id]);
    return linha ? resumo(linha) : null;
  }

  return {
    async doDia(dia) {
      const abertas = await banco.consultar<Linha>(
        `select ${RESUMO} from tarefas where estado = 'aberta' and prazo <= ? order by prazo, criada_em, rowid`,
        [dia],
      );
      const semPrazo = await banco.consultar<Linha>(
        `select ${RESUMO} from tarefas where estado = 'aberta' and prazo is null order by criada_em, rowid`,
      );
      const proximas = await banco.consultar<Linha>(
        `select ${RESUMO} from tarefas where estado = 'aberta' and prazo > ? order by prazo, criada_em, rowid`,
        [dia],
      );
      return { abertas: abertas.map(resumo), semPrazo: semPrazo.map(resumo), proximas: proximas.map(resumo) };
    },

    async feitasNoDia(dia) {
      const linhas = await banco.consultar<Linha>(
        `select t.id, t.titulo, t.esforco, t.prazo
           from tarefas t
           join conclusoes c on c.tarefa_id = t.id
          where c.tipo = 'concluida' and c.dia = ? and t.estado = 'concluida'
          group by t.id
          order by max(c.registrada_em), t.rowid`,
        [dia],
      );
      return linhas.map(resumo);
    },

    async criar({ titulo, prazo = null, esforco = 'M', notas = null, origem = 'manual' }) {
      const tarefa: TarefaResumo = { id: novoId(), titulo: tituloValido(titulo), esforco, prazo: prazoValido(prazo) };
      const agora = relogio.agora().toISOString();
      await banco.executar(
        `insert into tarefas (id, titulo, notas, esforco, prazo, origem, criada_em, atualizada_em)
         values (?, ?, ?, ?, ?, ?, ?, ?)`,
        [tarefa.id, tarefa.titulo, notas, esforco, tarefa.prazo, origem, agora, agora],
      );
      return tarefa;
    },

    async concluir(id) {
      return banco.transacao(async (tx) => {
        const tarefa = await mudarAberta(tx, id, `estado = 'concluida'`, []);
        if (!tarefa) return null;
        await tx.executar(
          `insert into conclusoes (id, tarefa_id, data_ocorrencia, dia, tipo, registrada_em) values (?, ?, ?, ?, 'concluida', ?)`,
          [novoId(), id, tarefa.prazo, relogio.dia(), relogio.agora().toISOString()],
        );
        return tarefa;
      });
    },

    async adiar(id, novoPrazo) {
      const prazo = prazoValido(novoPrazo);
      return banco.transacao((tx) => mudarAberta(tx, id, 'prazo = ?', [prazo]));
    },

    async editar(id, { titulo, prazo }) {
      const sets: string[] = [];
      const params: (string | null)[] = [];
      if (titulo !== undefined) {
        sets.push('titulo = ?');
        params.push(tituloValido(titulo));
      }
      if (prazo !== undefined) {
        sets.push('prazo = ?');
        params.push(prazoValido(prazo));
      }
      if (sets.length === 0) return null;
      return banco.transacao((tx) => mudarAberta(tx, id, sets.join(', '), params));
    },

    async remover(id) {
      return banco.transacao((tx) => mudarAberta(tx, id, `estado = 'removida'`, []));
    },

    async reabrir(id) {
      return banco.transacao(async (tx) => {
        const [atual] = await tx.consultar<{ estado: string; prazo: string | null }>('select estado, prazo from tarefas where id = ?', [
          id,
        ]);
        if (!atual || atual.estado === 'aberta') return null;
        const agora = relogio.agora().toISOString();
        await tx.executar(`update tarefas set estado = 'aberta', atualizada_em = ? where id = ?`, [agora, id]);
        if (atual.estado === 'concluida') {
          // A conclusão continua no livro; desfazer é um evento novo.
          await tx.executar(
            `insert into conclusoes (id, tarefa_id, data_ocorrencia, dia, tipo, registrada_em) values (?, ?, ?, ?, 'desfeita', ?)`,
            [novoId(), id, atual.prazo, relogio.dia(), agora],
          );
        }
        const [linha] = await tx.consultar<Linha>(`select ${RESUMO} from tarefas where id = ?`, [id]);
        return linha ? resumo(linha) : null;
      });
    },
  };
}
