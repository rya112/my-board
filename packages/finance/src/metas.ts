import type { BancoDoSubprojeto, ExecutorDoSubprojeto } from '@my-board/core';
import { paraCentavos } from './dinheiro.ts';

/**
 * Metas: valor alvo, prazo opcional e o quanto já foi guardado. O progresso é a soma dos
 * movimentos da meta: valores registrados à mão (guardei/retirei) e aportes/resgates do extrato
 * ligados a ela.
 */

export class ErroMeta extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroMeta';
  }
}

export type SituacaoMeta = 'atingida' | 'no-ritmo' | 'abaixo' | 'prazo-vencido' | 'sem-prazo' | 'sem-historico';

export interface ProgressoMeta {
  readonly id: number;
  readonly nome: string;
  readonly alvo: number;
  readonly guardado: number;
  readonly falta: number;
  /** 0 a 100. */
  readonly porcento: number;
  readonly prazo?: string;
  /** Meses de agora até o prazo, contando o atual. */
  readonly mesesRestantes?: number;
  /** Quanto guardar por mês para chegar no prazo. */
  readonly porMesNecessario?: number;
  /** Média por mês nos últimos 3 meses (sem o saldo inicial). */
  readonly ritmoMensal: number;
  /** Sem prazo: em quantos meses chega no ritmo atual. */
  readonly mesesNoRitmo?: number;
  readonly situacao: SituacaoMeta;
  readonly arquivada: boolean;
}

export interface MovimentoMeta {
  readonly id: number;
  readonly data: string;
  readonly valor: number;
  readonly nota: string | null;
  readonly inicial: boolean;
  readonly lancamentoId: number | null;
  readonly descricao: string | null;
}

export interface LancamentoDeInvestimento {
  readonly id: number;
  readonly data: string;
  readonly valor: number;
  readonly descricao: string;
  readonly categoria: string;
  readonly conta: string;
}

const NOMES_DE_INVESTIMENTO = ['Aporte em investimento', 'Resgate de investimento'];

/** "10000", "10.000", "R$ 10.000,50" → centavos positivos. */
export function lerValor(bruto: string): number {
  const valor = bruto.trim().replace(/^R\$\s*/i, '');
  let centavos: number;
  try {
    centavos = paraCentavos(valor);
  } catch {
    throw new ErroMeta('Valor inválido. Use, por exemplo, 10000 ou 10.000,00.');
  }
  if (centavos <= 0) throw new ErroMeta('O valor precisa ser maior que zero.');
  return centavos;
}

/** "2027-12" → "2027-12-01"; vazio → undefined. */
export function lerPrazo(bruto: string): string | undefined {
  const valor = bruto.trim();
  if (valor === '') return undefined;
  const m = valor.match(/^(\d{4})-(\d{2})$/);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw new ErroMeta('Prazo inválido. Use mês e ano.');
  return `${m[1]}-${m[2]}-01`;
}

const indiceDoMes = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;

/** Calcula o progresso a partir dos totais. Pura, para testar sem banco. */
export function calcularProgresso(
  meta: { id: number; nome: string; alvo: number; prazo?: string; arquivada: boolean },
  guardado: number,
  ultimosTresMeses: number,
  hoje: string,
): ProgressoMeta {
  const falta = Math.max(0, meta.alvo - guardado);
  const porcento = Math.max(0, Math.min(100, Math.floor((guardado / meta.alvo) * 100)));
  const ritmoMensal = Math.round(ultimosTresMeses / 3);
  const base = { ...meta, guardado, falta, porcento, ritmoMensal };

  if (falta === 0) return { ...base, situacao: 'atingida' };
  if (meta.prazo) {
    const mesesRestantes = indiceDoMes(meta.prazo) - indiceDoMes(hoje) + 1;
    if (mesesRestantes <= 0) return { ...base, mesesRestantes: 0, situacao: 'prazo-vencido' };
    const porMesNecessario = Math.ceil(falta / mesesRestantes);
    return { ...base, mesesRestantes, porMesNecessario, situacao: ritmoMensal >= porMesNecessario ? 'no-ritmo' : 'abaixo' };
  }
  if (ritmoMensal <= 0) return { ...base, situacao: 'sem-historico' };
  return { ...base, mesesNoRitmo: Math.ceil(falta / ritmoMensal), situacao: 'sem-prazo' };
}

function limparNome(bruto: string): string {
  const nome = bruto.replace(/\s+/g, ' ').trim();
  if (nome.length < 2 || nome.length > 60) throw new ErroMeta('O nome precisa ter de 2 a 60 caracteres.');
  return nome;
}

const dataValida = (data: string) => /^\d{4}-\d{2}-\d{2}$/.test(data) && !Number.isNaN(Date.parse(data));

/** Metas com progresso. `hoje` em AAAA-MM-DD (a data local de quem usa). */
export async function listarMetas(banco: ExecutorDoSubprojeto, hoje: string, { arquivadas = false } = {}): Promise<ProgressoMeta[]> {
  const desde = new Date(`${hoje.slice(0, 7)}-01T00:00:00Z`);
  desde.setUTCMonth(desde.getUTCMonth() - 2);
  const linhas = await banco.consultar<{
    id: number;
    nome: string;
    alvo: number;
    prazo: string | null;
    arquivada: number;
    guardado: number;
    recente: number;
  }>(
    `select m.id, m.nome, m.alvo, m.prazo, m.arquivada,
            coalesce(sum(v.valor), 0) as guardado,
            coalesce(sum(case when v.inicial = 0 and v.data >= ? and v.data <= ? then v.valor end), 0) as recente
     from metas m left join movimentos_meta v on v.meta_id = m.id
     where m.arquivada = ?
     group by m.id
     order by m.prazo is null, m.prazo, m.criada_em, m.id`,
    [desde.toISOString().slice(0, 10), hoje, arquivadas ? 1 : 0],
  );
  return linhas.map((r) =>
    calcularProgresso(
      { id: Number(r.id), nome: r.nome, alvo: Number(r.alvo), ...(r.prazo ? { prazo: r.prazo } : {}), arquivada: r.arquivada === 1 },
      Number(r.guardado),
      Number(r.recente),
      hoje,
    ),
  );
}

export async function criarMeta(
  banco: BancoDoSubprojeto,
  entrada: { nome: string; alvo: string; prazo: string; guardado: string },
  hoje: string,
): Promise<number> {
  const nome = limparNome(entrada.nome);
  const alvo = lerValor(entrada.alvo);
  const prazo = lerPrazo(entrada.prazo);
  const guardado = entrada.guardado.trim() === '' ? 0 : lerValor(entrada.guardado);
  return banco.transacao(async (tx) => {
    await tx.executar('insert into metas (nome, alvo, prazo) values (?, ?, ?)', [nome, alvo, prazo ?? null]);
    const [linha] = await tx.consultar<{ id: number }>('select last_insert_rowid() as id');
    const id = Number(linha?.id);
    if (guardado > 0) {
      await tx.executar(
        `insert into movimentos_meta (meta_id, data, valor, nota, inicial) values (?, ?, ?, 'Já guardado ao criar a meta', 1)`,
        [id, hoje, guardado],
      );
    }
    return id;
  });
}

export async function editarMeta(
  banco: ExecutorDoSubprojeto,
  id: number,
  entrada: { nome: string; alvo: string; prazo: string },
): Promise<void> {
  const nome = limparNome(entrada.nome);
  const alvo = lerValor(entrada.alvo);
  const prazo = lerPrazo(entrada.prazo);
  const n = await banco.executar('update metas set nome = ?, alvo = ?, prazo = ? where id = ?', [nome, alvo, prazo ?? null, id]);
  if (n === 0) throw new ErroMeta('Meta não encontrada.');
}

export async function arquivarMeta(banco: ExecutorDoSubprojeto, id: number, arquivada: boolean): Promise<void> {
  const n = await banco.executar('update metas set arquivada = ? where id = ?', [arquivada ? 1 : 0, id]);
  if (n === 0) throw new ErroMeta('Meta não encontrada.');
}

/** Apaga a meta e o histórico dela. Os lançamentos do extrato continuam; só deixam de estar ligados. */
export async function apagarMeta(banco: ExecutorDoSubprojeto, id: number): Promise<void> {
  const n = await banco.executar('delete from metas where id = ?', [id]);
  if (n === 0) throw new ErroMeta('Meta não encontrada.');
}

/** Registra um valor guardado (`tipo` "guardar") ou retirado ("retirar"). */
export async function registrarMovimento(
  banco: ExecutorDoSubprojeto,
  metaId: number,
  entrada: { tipo: string; valor: string; data: string; nota: string },
): Promise<void> {
  if (entrada.tipo !== 'guardar' && entrada.tipo !== 'retirar') throw new ErroMeta('Escolha guardar ou retirar.');
  const centavos = lerValor(entrada.valor);
  if (!dataValida(entrada.data)) throw new ErroMeta('Data inválida.');
  const nota = entrada.nota.replace(/\s+/g, ' ').trim().slice(0, 120) || null;
  const [meta] = await banco.consultar('select id from metas where id = ?', [metaId]);
  if (!meta) throw new ErroMeta('Meta não encontrada.');
  await banco.executar('insert into movimentos_meta (meta_id, data, valor, nota) values (?, ?, ?, ?)', [
    metaId,
    entrada.data,
    entrada.tipo === 'guardar' ? centavos : -centavos,
    nota,
  ]);
}

/** Apaga um registro. Se era um aporte/resgate do extrato, ele só deixa de estar ligado à meta. */
export async function apagarMovimento(banco: ExecutorDoSubprojeto, id: number): Promise<void> {
  const n = await banco.executar('delete from movimentos_meta where id = ?', [id]);
  if (n === 0) throw new ErroMeta('Registro não encontrado.');
}

export async function listarMovimentos(banco: ExecutorDoSubprojeto, metaId: number, { limite = 20 } = {}): Promise<MovimentoMeta[]> {
  const linhas = await banco.consultar<{
    id: number;
    data: string;
    valor: number;
    nota: string | null;
    inicial: number;
    lancamento_id: number | null;
    descricao: string | null;
  }>(
    `select v.id, v.data, v.valor, v.nota, v.inicial, v.lancamento_id, coalesce(l.descricao_limpa, l.descricao) as descricao
     from movimentos_meta v left join lancamentos l on l.id = v.lancamento_id
     where v.meta_id = ?
     order by v.data desc, v.id desc
     limit ?`,
    [metaId, limite],
  );
  return linhas.map((r) => ({
    id: Number(r.id),
    data: r.data,
    valor: Number(r.valor),
    nota: r.nota,
    inicial: r.inicial === 1,
    lancamentoId: r.lancamento_id === null ? null : Number(r.lancamento_id),
    descricao: r.descricao,
  }));
}

/**
 * Aportes e resgates do extrato que ainda não estão ligados a nenhuma meta. Reconhece a categoria
 * também por um nome antigo (renomeada, ela guarda o nome de antes como apelido).
 */
export async function listarInvestimentosSemMeta(banco: ExecutorDoSubprojeto, { limite = 30 } = {}): Promise<LancamentoDeInvestimento[]> {
  const nomes = NOMES_DE_INVESTIMENTO.map(() => '?').join(', ');
  const linhas = await banco.consultar<{ id: number; data: string; valor: number; descricao: string; categoria: string; conta: string }>(
    `select l.id, l.data, l.valor, coalesce(l.descricao_limpa, l.descricao) as descricao, c.nome as categoria, a.nome as conta
     from lancamentos l
     join categorias c on c.id = l.categoria_id
     join contas a on a.id = l.conta_id
     where l.duplicado_de is null
       and (c.nome in (${nomes}) or ${NOMES_DE_INVESTIMENTO.map(() => 'instr(c.apelidos, ?) > 0').join(' or ')})
       and not exists (select 1 from movimentos_meta v where v.lancamento_id = l.id)
     order by l.data desc, l.id desc
     limit ?`,
    // Nos apelidos (lista JSON), procura o nome entre aspas; sem json_each, que o SQLite do Android 8 pode não ter.
    [...NOMES_DE_INVESTIMENTO, ...NOMES_DE_INVESTIMENTO.map((n) => JSON.stringify(n)), limite],
  );
  return linhas.map((r) => ({
    id: Number(r.id),
    data: r.data,
    valor: Number(r.valor),
    descricao: r.descricao,
    categoria: r.categoria,
    conta: r.conta,
  }));
}

/** Liga um aporte (saída da conta = guardou) ou resgate (entrada = retirou) a uma meta. */
export async function ligarLancamento(banco: BancoDoSubprojeto, lancamentoId: number, metaId: number): Promise<void> {
  await banco.transacao(async (tx) => {
    const [meta] = await tx.consultar('select id from metas where id = ?', [metaId]);
    if (!meta) throw new ErroMeta('Meta não encontrada.');
    const [l] = await tx.consultar<{ data: string; valor: number }>(
      'select data, valor from lancamentos where id = ? and duplicado_de is null',
      [lancamentoId],
    );
    if (!l) throw new ErroMeta('Lançamento não encontrado.');
    const [ligado] = await tx.consultar('select meta_id from movimentos_meta where lancamento_id = ?', [lancamentoId]);
    if (ligado) throw new ErroMeta('Este lançamento já está ligado a uma meta.');
    await tx.executar('insert into movimentos_meta (meta_id, data, valor, lancamento_id) values (?, ?, ?, ?)', [
      metaId,
      l.data,
      -Number(l.valor),
      lancamentoId,
    ]);
  });
}
