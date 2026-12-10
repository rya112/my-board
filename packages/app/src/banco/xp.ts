/**
 * O livro-razão do XP (#14) no banco: `xp_lancamentos` só recebe inserções. Concluir lança o
 * XP calculado pelo `core`; desfazer lança o estorno do que aquela conclusão rendeu. As funções
 * recebem o executor da transação da própria conclusão: ou entram as duas coisas, ou nenhuma.
 */
import { type ConfigXp, calcularXp, type Esforco, lerConfigXp, type XpDaConclusao } from '@my-board/core';
import type { Banco, Executor } from './banco.ts';

/** Chave da configuração do XP na tabela `configuracoes`. */
export const CHAVE_XP = 'xp';

export async function configXpDoBanco(ex: Executor): Promise<ConfigXp> {
  const [linha] = await ex.consultar<{ valor: string }>('select valor from configuracoes where chave = ?', [CHAVE_XP]);
  return lerConfigXp(linha ? (JSON.parse(linha.valor) as unknown) : undefined);
}

async function saldoNoDia(ex: Executor, dia: string): Promise<number> {
  const [linha] = await ex.consultar<{ total: number | null }>('select sum(pontos) as total from xp_lancamentos where dia = ?', [dia]);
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
    jaNoDia: await saldoNoDia(ex, dia),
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

/** O saldo de XP de hoje e o total. */
export async function saldoXp(banco: Banco, dia: string): Promise<{ hoje: number; total: number }> {
  const [linha] = await banco.consultar<{ total: number | null }>('select sum(pontos) as total from xp_lancamentos');
  return { hoje: await saldoNoDia(banco, dia), total: Number(linha?.total ?? 0) };
}
