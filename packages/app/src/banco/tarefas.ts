import {
  dataValida,
  type Esforco,
  MAX_TITULO,
  ocorreEm,
  type Recorrencia,
  type RepositorioTarefas,
  recorrenciaValida,
  type TarefaResumo,
} from '@my-board/core';
import type { Banco, Executor } from './banco.ts';
import { estornarConclusao, lancarConclusao } from './xp.ts';

/** De onde vêm o instante e o dia de hoje (no fuso do aparelho). Nos testes, um relógio fixo. */
export interface Relogio {
  agora(): Date;
  dia(): string;
}

const RESUMO = 'id, titulo, esforco, prazo, recorrencia';

interface Linha {
  id: string;
  titulo: string;
  esforco: Esforco;
  prazo: string | null;
  recorrencia: string | null;
}

/** A recorrência gravada, ou `null` se não há (ou se o texto não for uma recorrência válida). */
function lerRecorrencia(texto: string | null): Recorrencia | null {
  if (texto === null) return null;
  try {
    const r = JSON.parse(texto) as Recorrencia;
    return typeof r === 'object' && r !== null && recorrenciaValida(r) ? r : null;
  } catch {
    return null;
  }
}

function resumo(l: Linha): TarefaResumo {
  const recorrencia = lerRecorrencia(l.recorrencia);
  return { id: l.id, titulo: l.titulo, esforco: l.esforco, prazo: l.prazo, ...(recorrencia ? { recorrencia } : {}) };
}

/** Uma recorrente precisa do dia da primeira ocorrência para saber quando começa. */
const recorrente = (l: Linha) => l.prazo !== null && lerRecorrencia(l.recorrencia) !== null;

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

/** O último evento do livro para a ocorrência `dia` de cada tarefa (`concluida` ou `desfeita`). */
async function estadoDasOcorrencias(tx: Executor, dia: string, ids?: readonly string[]): Promise<Map<string, string>> {
  const filtro = ids ? ` and tarefa_id in (${ids.map(() => '?').join(', ')})` : '';
  const linhas = await tx.consultar<{ tarefa_id: string; tipo: string }>(
    `select tarefa_id, tipo from conclusoes where data_ocorrencia = ?${filtro} order by registrada_em, rowid`,
    [dia, ...(ids ?? [])],
  );
  const estado = new Map<string, string>();
  for (const l of linhas) estado.set(l.tarefa_id, l.tipo);
  return estado;
}

export function criarRepositorioTarefas(
  banco: Banco,
  relogio: Relogio,
  novoId: () => string = () => crypto.randomUUID(),
): RepositorioTarefas {
  async function linha(tx: Executor, id: string): Promise<(Linha & { estado: string; criada_em: string }) | undefined> {
    const [l] = await tx.consultar<Linha & { estado: string; criada_em: string }>(
      `select ${RESUMO}, estado, criada_em from tarefas where id = ?`,
      [id],
    );
    return l;
  }

  /** O XP da conclusão (#14), na mesma transação. */
  function lancar(tx: Executor, atual: Linha & { criada_em: string }, ocorrencia: string | null) {
    return lancarConclusao(
      tx,
      { novoId, agora: relogio.agora(), dia: relogio.dia() },
      { id: atual.id, titulo: atual.titulo, esforco: atual.esforco, criadaEm: atual.criada_em },
      ocorrencia,
    );
  }

  /**
   * Muda uma tarefa aberta e devolve como ficou; `null` se ela não estava aberta.
   * `soSimples`: só se não for recorrente.
   */
  async function mudarAberta(tx: Executor, id: string, sets: string, params: readonly (string | null)[], soSimples = false) {
    const filtro = soSimples ? ' and recorrencia is null' : '';
    const mudou = await tx.executar(`update tarefas set ${sets}, atualizada_em = ? where id = ? and estado = 'aberta'${filtro}`, [
      ...params,
      relogio.agora().toISOString(),
      id,
    ]);
    if (mudou === 0) return null;
    const l = await linha(tx, id);
    return l ? resumo(l) : null;
  }

  async function registrar(tx: Executor, id: string, ocorrencia: string | null, tipo: 'concluida' | 'desfeita') {
    await tx.executar(`insert into conclusoes (id, tarefa_id, data_ocorrencia, dia, tipo, registrada_em) values (?, ?, ?, ?, ?, ?)`, [
      novoId(),
      id,
      ocorrencia,
      relogio.dia(),
      tipo,
      relogio.agora().toISOString(),
    ]);
  }

  return {
    async doDia(dia) {
      const abertas = await banco.consultar<Linha>(
        `select ${RESUMO} from tarefas where estado = 'aberta' and recorrencia is null and prazo <= ? order by prazo, criada_em, rowid`,
        [dia],
      );
      const semPrazo = await banco.consultar<Linha>(
        `select ${RESUMO} from tarefas where estado = 'aberta' and recorrencia is null and prazo is null order by criada_em, rowid`,
      );
      const proximas = await banco.consultar<Linha>(
        `select ${RESUMO} from tarefas where estado = 'aberta' and recorrencia is null and prazo > ? order by prazo, criada_em, rowid`,
        [dia],
      );
      const recorrentes = (
        await banco.consultar<Linha>(
          `select ${RESUMO} from tarefas where estado = 'aberta' and recorrencia is not null order by criada_em, rowid`,
        )
      ).filter(recorrente);
      const feitas = await estadoDasOcorrencias(banco, dia);
      const deHoje = recorrentes
        .filter((l) => ocorreEm(lerRecorrencia(l.recorrencia) as Recorrencia, l.prazo as string, dia) && feitas.get(l.id) !== 'concluida')
        .map((l) => ({ ...resumo(l), prazo: dia }));
      return {
        // Atrasadas primeiro; as ocorrências de hoje junto com as tarefas de hoje.
        abertas: [...abertas.map(resumo), ...deHoje].sort((a, b) => (a.prazo ?? '').localeCompare(b.prazo ?? '')),
        semPrazo: semPrazo.map(resumo),
        proximas: proximas.map(resumo),
        recorrentes: recorrentes.map(resumo),
      };
    },

    async feitasNoDia(dia) {
      const simples = await banco.consultar<Linha & { quando: string }>(
        `select t.id, t.titulo, t.esforco, t.prazo, t.recorrencia, max(c.registrada_em) as quando
           from tarefas t
           join conclusoes c on c.tarefa_id = t.id
          where c.tipo = 'concluida' and c.dia = ? and t.estado = 'concluida' and t.recorrencia is null
          group by t.id`,
        [dia],
      );
      // Recorrentes: a ocorrência do dia, se o último evento dela é uma conclusão.
      const eventos = await banco.consultar<Linha & { tipo: string; quando: string }>(
        `select t.id, t.titulo, t.esforco, t.prazo, t.recorrencia, c.tipo, c.registrada_em as quando
           from tarefas t
           join conclusoes c on c.tarefa_id = t.id
          where c.data_ocorrencia = ? and t.estado = 'aberta' and t.recorrencia is not null
          order by c.registrada_em, c.rowid`,
        [dia],
      );
      const ultimo = new Map<string, Linha & { tipo: string; quando: string }>();
      for (const e of eventos) ultimo.set(e.id, e);
      const recorrentes = [...ultimo.values()].filter((e) => e.tipo === 'concluida').map((e) => ({ ...e, prazo: dia }));
      return [...simples, ...recorrentes].sort((a, b) => a.quando.localeCompare(b.quando)).map(resumo);
    },

    async criar({ titulo, prazo = null, esforco = 'M', notas = null, origem = 'manual', recorrencia = null }) {
      if (recorrencia !== null) {
        if (!recorrenciaValida(recorrencia)) throw new Error('Recorrência inválida.');
        if (prazo === null) throw new Error('Uma tarefa recorrente precisa do dia da primeira ocorrência.');
      }
      const tarefa: TarefaResumo = {
        id: novoId(),
        titulo: tituloValido(titulo),
        esforco,
        prazo: prazoValido(prazo),
        ...(recorrencia ? { recorrencia } : {}),
      };
      const agora = relogio.agora().toISOString();
      await banco.executar(
        `insert into tarefas (id, titulo, notas, esforco, prazo, recorrencia, origem, criada_em, atualizada_em)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [tarefa.id, tarefa.titulo, notas, esforco, tarefa.prazo, recorrencia ? JSON.stringify(recorrencia) : null, origem, agora, agora],
      );
      return tarefa;
    },

    async concluir(id) {
      return banco.transacao(async (tx) => {
        const atual = await linha(tx, id);
        if (atual && recorrente(atual)) {
          if (atual.estado !== 'aberta') return null;
          const hoje = relogio.dia();
          if (!ocorreEm(lerRecorrencia(atual.recorrencia) as Recorrencia, atual.prazo as string, hoje)) return null;
          if ((await estadoDasOcorrencias(tx, hoje, [id])).get(id) === 'concluida') return null;
          await registrar(tx, id, hoje, 'concluida');
          return { ...resumo(atual), prazo: hoje, xp: await lancar(tx, atual, hoje) };
        }
        const tarefa = await mudarAberta(tx, id, `estado = 'concluida'`, []);
        if (!tarefa || !atual) return null;
        await registrar(tx, id, tarefa.prazo, 'concluida');
        return { ...tarefa, xp: await lancar(tx, atual, null) };
      });
    },

    async adiar(id, novoPrazo) {
      const prazo = prazoValido(novoPrazo);
      return banco.transacao((tx) => mudarAberta(tx, id, 'prazo = ?', [prazo], true));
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
      return banco.transacao(async (tx) => {
        // Recorrente sem dia de início deixaria de repetir sem ninguém pedir.
        const atual = await linha(tx, id);
        if (atual && recorrente(atual) && prazo === null) return null;
        return mudarAberta(tx, id, sets.join(', '), params);
      });
    },

    async remover(id) {
      return banco.transacao((tx) => mudarAberta(tx, id, `estado = 'removida'`, []));
    },

    async reabrir(id) {
      return banco.transacao(async (tx) => {
        const atual = await linha(tx, id);
        if (!atual) return null;
        if (atual.estado === 'aberta') {
          // Recorrente: desfaz a conclusão da ocorrência de hoje.
          if (!recorrente(atual)) return null;
          const hoje = relogio.dia();
          const estado = (await estadoDasOcorrencias(tx, hoje, [id])).get(id);
          if (estado !== 'concluida') return null;
          await registrar(tx, id, hoje, 'desfeita');
          await estornarConclusao(tx, { novoId, agora: relogio.agora() }, id, hoje);
          return { ...resumo(atual), prazo: hoje };
        }
        await tx.executar(`update tarefas set estado = 'aberta', atualizada_em = ? where id = ?`, [relogio.agora().toISOString(), id]);
        // A conclusão continua no livro; desfazer é um evento novo.
        if (atual.estado === 'concluida') {
          await registrar(tx, id, atual.prazo, 'desfeita');
          await estornarConclusao(tx, { novoId, agora: relogio.agora() }, id, null);
        }
        const l = await linha(tx, id);
        return l ? resumo(l) : null;
      });
    },
  };
}
