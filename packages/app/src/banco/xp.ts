/**
 * O livro-razão do XP (#14) no banco: `xp_lancamentos` só recebe inserções. Concluir lança o
 * XP calculado pelo `core`; desfazer lança o estorno do que aquela conclusão rendeu. As funções
 * recebem o executor da transação da própria conclusão: ou entram as duas coisas, ou nenhuma.
 */
import {
  type ConfigXp,
  calcularXp,
  type Esforco,
  lerConfigXp,
  type Missao,
  motivoParaNaoResgatar,
  type Recompensa,
  type Resgate,
  type XpDaConclusao,
  xpDaMissao,
} from '@my-board/core';
import type { Banco, Executor } from './banco.ts';
import type { Relogio } from './tarefas.ts';

/** Chave da configuração do XP na tabela `configuracoes`. */
export const CHAVE_XP = 'xp';

export async function configXpDoBanco(ex: Executor): Promise<ConfigXp> {
  const [linha] = await ex.consultar<{ valor: string }>('select valor from configuracoes where chave = ?', [CHAVE_XP]);
  return lerConfigXp(linha ? (JSON.parse(linha.valor) as unknown) : undefined);
}

/**
 * O XP ganho no dia, sem os resgates (gastam saldo, não são ganho). `soTarefas`: só conclusões
 * e estornos, para o teto do dia (o XP extra das missões não come o teto das tarefas).
 */
async function saldoNoDia(ex: Executor, dia: string, soTarefas = false): Promise<number> {
  const filtro = soTarefas ? `motivo in ('conclusao', 'estorno')` : `motivo <> 'resgate'`;
  const [linha] = await ex.consultar<{ total: number | null }>(
    `select sum(pontos) as total from xp_lancamentos where dia = ? and ${filtro}`,
    [dia],
  );
  return Number(linha?.total ?? 0);
}

/** O saldo para gastar na loja: tudo o que entrou menos estornos e resgates. */
async function saldoTotal(ex: Executor): Promise<number> {
  const [linha] = await ex.consultar<{ total: number | null }>('select sum(pontos) as total from xp_lancamentos');
  return Number(linha?.total ?? 0);
}

interface Contexto {
  readonly novoId: () => string;
  readonly agora: Date;
  /** Hoje, no fuso do aparelho. */
  readonly dia: string;
}

/**
 * Lança o XP de uma conclusão. `ocorrencia`: o dia da ocorrência, numa recorrente (cada uma
 * rende à parte); `null` numa tarefa simples. Com o XP desligado, não lança nada.
 */
export async function lancarConclusao(
  ex: Executor,
  { novoId, agora, dia }: Contexto,
  tarefa: { id: string; titulo: string; esforco: Esforco; criadaEm: string },
  ocorrencia: string | null,
): Promise<XpDaConclusao | null> {
  const xp = calcularXp({
    config: await configXpDoBanco(ex),
    esforco: tarefa.esforco,
    titulo: tarefa.titulo,
    criadaEm: tarefa.criadaEm,
    concluidaEm: agora.toISOString(),
    jaNoDia: await saldoNoDia(ex, dia, true),
  });
  if (!xp) return null;
  await ex.executar(
    `insert into xp_lancamentos (id, tarefa_id, ocorrencia, dia, pontos, motivo, regra, registrado_em) values (?, ?, ?, ?, ?, 'conclusao', ?, ?)`,
    [novoId(), tarefa.id, ocorrencia, dia, xp.pontos, xp.regra, agora.toISOString()],
  );
  return xp;
}

/**
 * Desfazer uma conclusão: lança o inverso do saldo daquela tarefa (ou ocorrência), no dia em
 * que o XP entrou, para o saldo de cada dia continuar certo. Devolve quanto estornou.
 */
export async function estornarConclusao(
  ex: Executor,
  { novoId, agora }: Omit<Contexto, 'dia'>,
  tarefaId: string,
  ocorrencia: string | null,
): Promise<number> {
  const [linha] = await ex.consultar<{ saldo: number | null; dia: string | null }>(
    `select sum(pontos) as saldo,
            (select dia from xp_lancamentos
              where tarefa_id = ? and ocorrencia is ? and motivo = 'conclusao'
              order by registrado_em desc, rowid desc limit 1) as dia
       from xp_lancamentos where tarefa_id = ? and ocorrencia is ?`,
    [tarefaId, ocorrencia, tarefaId, ocorrencia],
  );
  const saldo = Number(linha?.saldo ?? 0);
  if (saldo <= 0 || !linha?.dia) return 0;
  await ex.executar(
    `insert into xp_lancamentos (id, tarefa_id, ocorrencia, dia, pontos, motivo, regra, registrado_em) values (?, ?, ?, ?, ?, 'estorno', null, ?)`,
    [novoId(), tarefaId, ocorrencia, linha.dia, -saldo, agora.toISOString()],
  );
  return saldo;
}

/** O XP ganho hoje e o saldo (o que sobra depois dos resgates). */
export async function saldoXp(banco: Banco, dia: string): Promise<{ hoje: number; total: number }> {
  return { hoje: await saldoNoDia(banco, dia), total: await saldoTotal(banco) };
}

export interface ResumoXp {
  /** Ganho desde sempre, sem contar resgates: é o que dá o nível. */
  readonly ganho: number;
  /** O que dá para gastar na loja. */
  readonly saldo: number;
  /** Ganho entre `de` e `ate` (a semana, na tela de progresso). */
  readonly periodo: number;
}

export async function resumoXp(banco: Banco, de: string, ate: string): Promise<ResumoXp> {
  const [linha] = await banco.consultar<{ ganho: number | null; saldo: number | null; periodo: number | null }>(
    `select sum(case when motivo <> 'resgate' then pontos end) as ganho,
            sum(pontos) as saldo,
            sum(case when motivo <> 'resgate' and dia between ? and ? then pontos end) as periodo
       from xp_lancamentos`,
    [de, ate],
  );
  return { ganho: Number(linha?.ganho ?? 0), saldo: Number(linha?.saldo ?? 0), periodo: Number(linha?.periodo ?? 0) };
}

/**
 * Resgata uma recompensa: um lançamento negativo, só se o saldo cobrir (o saldo nunca fica
 * negativo). Numa transação, para dois toques seguidos não gastarem o mesmo XP duas vezes.
 */
export async function resgatar(banco: Banco, { novoId, agora, dia }: Contexto, recompensa: Recompensa): Promise<Resgate> {
  return banco.transacao(async (tx) => {
    const motivo = motivoParaNaoResgatar(await saldoTotal(tx), recompensa.custo);
    if (motivo) throw new Error(motivo);
    const id = novoId();
    await tx.executar(
      `insert into xp_lancamentos (id, tarefa_id, ocorrencia, dia, pontos, motivo, regra, registrado_em, descricao)
       values (?, null, null, ?, ?, 'resgate', null, ?, ?)`,
      [id, dia, -recompensa.custo, agora.toISOString(), recompensa.nome],
    );
    return { id, dia, nome: recompensa.nome, custo: recompensa.custo };
  });
}

/** Os resgates, do mais novo para o mais antigo. */
export async function resgates(banco: Banco): Promise<Resgate[]> {
  const linhas = await banco.consultar<{ id: string; dia: string; nome: string | null; custo: number }>(
    `select id, dia, descricao as nome, -pontos as custo from xp_lancamentos
      where motivo = 'resgate' order by registrado_em desc, rowid desc`,
  );
  return linhas.map((l) => ({ id: l.id, dia: l.dia, nome: l.nome ?? 'Recompensa', custo: Number(l.custo) }));
}

/** Os ids das missões marcadas na semana que começa em `semana` (marcações menos estornos). */
export async function missoesFeitas(ex: Executor, semana: string): Promise<string[]> {
  const linhas = await ex.consultar<{ missao_id: string }>(
    `select missao_id from xp_lancamentos
      where ocorrencia = ? and missao_id is not null and motivo in ('missao', 'missao-estorno')
      group by missao_id
     having sum(case motivo when 'missao' then 1 else -1 end) > 0
      order by min(rowid)`,
    [semana],
  );
  return linhas.map((l) => l.missao_id);
}

/**
 * Marca a missão na semana: lança o XP extra (0 com o XP desligado, mas a marcação fica).
 * Devolve o XP lançado. Recusa marcar duas vezes na mesma semana.
 */
export async function marcarMissao(banco: Banco, { novoId, agora, dia }: Contexto, missao: Missao, semana: string): Promise<number> {
  return banco.transacao(async (tx) => {
    if ((await missoesFeitas(tx, semana)).includes(missao.id)) throw new Error('Essa missão já foi marcada nesta semana.');
    const pontos = xpDaMissao(await configXpDoBanco(tx), missao);
    await tx.executar(
      `insert into xp_lancamentos (id, tarefa_id, ocorrencia, dia, pontos, motivo, regra, registrado_em, descricao, missao_id)
       values (?, null, ?, ?, ?, 'missao', null, ?, ?, ?)`,
      [novoId(), semana, dia, pontos, agora.toISOString(), missao.nome, missao.id],
    );
    return pontos;
  });
}

/** Desmarca: estorna o XP da última marcação, no dia em que ele entrou. */
export async function desmarcarMissao(
  banco: Banco,
  { novoId, agora }: Omit<Contexto, 'dia'>,
  missaoId: string,
  semana: string,
): Promise<void> {
  await banco.transacao(async (tx) => {
    if (!(await missoesFeitas(tx, semana)).includes(missaoId)) throw new Error('Essa missão não está marcada nesta semana.');
    const [ultima] = await tx.consultar<{ pontos: number; dia: string; descricao: string | null }>(
      `select pontos, dia, descricao from xp_lancamentos
        where missao_id = ? and ocorrencia = ? and motivo = 'missao'
        order by registrado_em desc, rowid desc limit 1`,
      [missaoId, semana],
    );
    if (!ultima) throw new Error('Essa missão não está marcada nesta semana.');
    await tx.executar(
      `insert into xp_lancamentos (id, tarefa_id, ocorrencia, dia, pontos, motivo, regra, registrado_em, descricao, missao_id)
       values (?, null, ?, ?, ?, 'missao-estorno', null, ?, ?, ?)`,
      [novoId(), semana, ultima.dia, -Number(ultima.pontos), agora.toISOString(), ultima.descricao, missaoId],
    );
  });
}

/** O que os `Dados` usam do livro-razão do XP. */
export interface RepositorioXp {
  saldo(dia: string): Promise<{ hoje: number; total: number }>;
  resumo(de: string, ate: string): Promise<ResumoXp>;
  resgatar(recompensa: Recompensa): Promise<Resgate>;
  resgates(): Promise<Resgate[]>;
  missoesFeitas(semana: string): Promise<string[]>;
  marcarMissao(missao: Missao, semana: string): Promise<number>;
  desmarcarMissao(missaoId: string, semana: string): Promise<void>;
}

export function repositorioXp(banco: Banco, relogio: Relogio, novoId: () => string = () => crypto.randomUUID()): RepositorioXp {
  return {
    saldo: (dia) => saldoXp(banco, dia),
    resumo: (de, ate) => resumoXp(banco, de, ate),
    resgatar: (r) => resgatar(banco, { novoId, agora: relogio.agora(), dia: relogio.dia() }, r),
    resgates: () => resgates(banco),
    missoesFeitas: (semana) => missoesFeitas(banco, semana),
    marcarMissao: (m, semana) => marcarMissao(banco, { novoId, agora: relogio.agora(), dia: relogio.dia() }, m, semana),
    desmarcarMissao: (id, semana) => desmarcarMissao(banco, { novoId, agora: relogio.agora() }, id, semana),
  };
}
