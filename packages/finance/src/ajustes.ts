import type { BancoDoSubprojeto, ExecutorDoSubprojeto } from '@my-board/core';
import { categorizar, ErroCategoria, gravarRegra } from './categorias.ts';
import type { TipoConta } from './extrato.ts';
import { type Direcao, normalizarTexto, type TipoCategoria } from './regras.ts';

/**
 * Ajustes: categorias, regras e nomes de contas. Toda mudança que afeta sugestões reaplica a
 * categorização, que nunca mexe em lançamentos revisados nem em categorias escolhidas à mão.
 */

const TIPOS: readonly TipoCategoria[] = ['despesa', 'receita', 'movimentacao'];

export interface UsoDaCategoria {
  readonly id: number;
  readonly nome: string;
  readonly tipo: TipoCategoria;
  readonly lancamentos: number;
  readonly regras: number;
}

export interface DetalheDaRegra {
  readonly id: number;
  readonly padrao: string;
  readonly direcao: Direcao | null;
  readonly tipoConta: TipoConta | null;
  readonly categoriaId: number;
  readonly categoria: string;
  readonly origem: 'sistema' | 'usuario';
  /** Lançamentos com sugestão vinda desta regra agora. */
  readonly casos: number;
}

export interface InfoDaConta {
  readonly id: number;
  readonly nome: string;
  readonly tipo: TipoConta;
  readonly moeda: string;
  readonly final: string | null;
  readonly lancamentos: number;
}

function limparNome(bruto: string): string {
  const nome = bruto.replace(/\s+/g, ' ').trim();
  if (nome.length < 2 || nome.length > 40) throw new ErroCategoria('O nome precisa ter de 2 a 40 caracteres.');
  return nome;
}

function conferirTipo(tipo: string): TipoCategoria {
  const achado = TIPOS.find((t) => t === tipo);
  if (!achado) throw new ErroCategoria('Tipo de categoria inválido.');
  return achado;
}

/** Sem diferenciar maiúsculas (o lower() do SQLite só conhece ASCII, então a comparação é aqui). */
async function garantirNomeUnico(tx: ExecutorDoSubprojeto, nome: string, excetoId?: number): Promise<void> {
  const linhas = await tx.consultar<{ id: number; nome: string }>('select id, nome from categorias');
  const chave = nome.toLocaleLowerCase('pt-BR');
  if (linhas.some((c) => Number(c.id) !== excetoId && c.nome.toLocaleLowerCase('pt-BR') === chave)) {
    throw new ErroCategoria(`Já existe uma categoria chamada “${nome}”.`);
  }
}

function lerApelidos(json: string): string[] {
  try {
    const lista: unknown = JSON.parse(json);
    return Array.isArray(lista) ? lista.filter((a): a is string => typeof a === 'string') : [];
  } catch {
    return [];
  }
}

const proximaPosicao = '(select coalesce(max(posicao), 0) + 5 from categorias where tipo = ?)';

// ---------- Categorias ----------

export async function listarUsoDasCategorias(banco: ExecutorDoSubprojeto): Promise<UsoDaCategoria[]> {
  const linhas = await banco.consultar<{ id: number; nome: string; tipo: TipoCategoria; lancamentos: number; regras: number }>(
    `select c.id, c.nome, c.tipo,
            (select count(*) from lancamentos l where l.categoria_id = c.id and l.duplicado_de is null) as lancamentos,
            (select count(*) from regras r where r.categoria_id = c.id) as regras
     from categorias c
     order by c.posicao, c.nome`,
  );
  return linhas.map((r) => ({
    id: Number(r.id),
    nome: r.nome,
    tipo: r.tipo,
    lancamentos: Number(r.lancamentos),
    regras: Number(r.regras),
  }));
}

export async function criarCategoria(banco: BancoDoSubprojeto, entrada: { nome: string; tipo: string }): Promise<number> {
  const nome = limparNome(entrada.nome);
  const tipo = conferirTipo(entrada.tipo);
  return banco.transacao(async (tx) => {
    await garantirNomeUnico(tx, nome);
    await tx.executar(`insert into categorias (nome, tipo, posicao, apelidos) values (?, ?, ${proximaPosicao}, ?)`, [
      nome,
      tipo,
      tipo,
      JSON.stringify([nome]),
    ]);
    const [linha] = await tx.consultar<{ id: number }>('select last_insert_rowid() as id');
    return Number(linha?.id);
  });
}

/**
 * Renomeia e/ou muda o tipo. O nome antigo fica como apelido, para a categoria do C6 que apontava
 * para ele continuar caindo nela. Ao mudar de tipo, ela vai para o fim do novo grupo.
 */
export async function editarCategoria(banco: BancoDoSubprojeto, id: number, entrada: { nome: string; tipo: string }): Promise<void> {
  const nome = limparNome(entrada.nome);
  const tipo = conferirTipo(entrada.tipo);
  await banco.transacao(async (tx) => {
    const [atual] = await tx.consultar<{ nome: string; apelidos: string }>('select nome, apelidos from categorias where id = ?', [id]);
    if (!atual) throw new ErroCategoria('Categoria não encontrada.');
    await garantirNomeUnico(tx, nome, id);
    const apelidos = [...new Set([...lerApelidos(atual.apelidos), atual.nome])];
    await tx.executar(
      `update categorias set nome = ?, apelidos = ?, tipo = ?,
         posicao = case when tipo = ? then posicao else ${proximaPosicao} end
       where id = ?`,
      [nome, JSON.stringify(apelidos), tipo, tipo, tipo, id],
    );
  });
}

/**
 * Apaga uma categoria.
 * - Com `moverPara`: lançamentos e regras passam para a outra categoria, como estavam (revisados continuam revisados).
 * - Sem `moverPara`: os lançamentos ficam sem categoria e voltam para a revisão; as regras dela são apagadas.
 * Devolve quantos lançamentos foram afetados.
 */
export async function apagarCategoria(banco: BancoDoSubprojeto, id: number, opcoes: { moverPara?: number } = {}): Promise<number> {
  return banco.transacao(async (tx) => {
    const [atual] = await tx.consultar<{ nome: string; apelidos: string }>('select nome, apelidos from categorias where id = ?', [id]);
    if (!atual) throw new ErroCategoria('Categoria não encontrada.');
    let afetados: number;
    if (opcoes.moverPara !== undefined) {
      if (opcoes.moverPara === id) throw new ErroCategoria('Escolha outra categoria para receber os lançamentos.');
      const [destino] = await tx.consultar<{ apelidos: string }>('select apelidos from categorias where id = ?', [opcoes.moverPara]);
      if (!destino) throw new ErroCategoria('A categoria de destino não existe.');
      afetados = await tx.executar('update lancamentos set categoria_id = ? where categoria_id = ?', [opcoes.moverPara, id]);
      await tx.executar('update regras set categoria_id = ? where categoria_id = ?', [opcoes.moverPara, id]);
      // A de destino passa a responder também pelos nomes da apagada (ex.: mapa das categorias do C6).
      const apelidos = [...new Set([...lerApelidos(destino.apelidos), ...lerApelidos(atual.apelidos), atual.nome])];
      await tx.executar('update categorias set apelidos = ? where id = ?', [JSON.stringify(apelidos), opcoes.moverPara]);
    } else {
      afetados = await tx.executar(
        `update lancamentos set categoria_id = null, origem_categoria = null, regra_id = null, estorno_de = null, revisado = 0
         where categoria_id = ?`,
        [id],
      );
    }
    await tx.executar('delete from categorias where id = ?', [id]);
    await categorizar(tx);
    return afetados;
  });
}

// ---------- Regras ----------

export async function listarDetalhesDasRegras(banco: ExecutorDoSubprojeto): Promise<DetalheDaRegra[]> {
  const linhas = await banco.consultar<{
    id: number;
    padrao: string;
    direcao: Direcao | null;
    tipo_conta: TipoConta | null;
    categoria_id: number;
    nome: string;
    origem: DetalheDaRegra['origem'];
    casos: number;
  }>(
    `select r.id, r.padrao, r.direcao, r.tipo_conta, r.categoria_id, c.nome, r.origem,
            (select count(*) from lancamentos l where l.regra_id = r.id and l.duplicado_de is null) as casos
     from regras r join categorias c on c.id = r.categoria_id
     order by r.origem = 'usuario' desc, r.padrao, r.id`,
  );
  return linhas.map((r) => ({
    id: Number(r.id),
    padrao: r.padrao,
    direcao: r.direcao,
    tipoConta: r.tipo_conta,
    categoriaId: Number(r.categoria_id),
    categoria: r.nome,
    origem: r.origem,
    casos: Number(r.casos),
  }));
}

/** Como vem do formulário: direção e tipo de conta vazios valem "qualquer". */
export interface EntradaDeRegra {
  readonly padrao: string;
  readonly direcao: string;
  readonly tipoConta: string;
  readonly categoriaId: number;
}

function conferirRegra(entrada: EntradaDeRegra): { padrao: string; direcao: Direcao | null; tipoConta: TipoConta | null } {
  const padrao = normalizarTexto(entrada.padrao);
  if (padrao.length < 3) throw new ErroCategoria('O texto da regra precisa ter pelo menos 3 letras.');
  if (padrao.length > 80) throw new ErroCategoria('O texto da regra pode ter no máximo 80 caracteres.');
  const direcao =
    entrada.direcao === 'saida' || entrada.direcao === 'entrada' ? entrada.direcao : entrada.direcao === '' ? null : undefined;
  const tipoConta =
    entrada.tipoConta === 'conta' || entrada.tipoConta === 'cartao' ? entrada.tipoConta : entrada.tipoConta === '' ? null : undefined;
  if (direcao === undefined || tipoConta === undefined) throw new ErroCategoria('Filtro da regra inválido.');
  return { padrao, direcao, tipoConta };
}

async function garantirCategoria(tx: ExecutorDoSubprojeto, id: number): Promise<void> {
  const [linha] = await tx.consultar('select id from categorias where id = ?', [id]);
  if (!linha) throw new ErroCategoria('Categoria não encontrada.');
}

/** Cria (ou, se já existir com os mesmos filtros, atualiza) uma regra da pessoa. Devolve quantos lançamentos ganharam ou mudaram de sugestão. */
export async function criarRegra(banco: BancoDoSubprojeto, entrada: EntradaDeRegra): Promise<number> {
  const regra = conferirRegra(entrada);
  return banco.transacao(async (tx) => {
    await garantirCategoria(tx, entrada.categoriaId);
    await gravarRegra(tx, { ...regra, categoriaId: entrada.categoriaId });
    return categorizar(tx);
  });
}

/** Edita uma regra (de qualquer origem; editada, ela passa a ser da pessoa). */
export async function editarRegra(banco: BancoDoSubprojeto, id: number, entrada: EntradaDeRegra): Promise<number> {
  const regra = conferirRegra(entrada);
  return banco.transacao(async (tx) => {
    const [atual] = await tx.consultar('select id from regras where id = ?', [id]);
    if (!atual) throw new ErroCategoria('Regra não encontrada.');
    await garantirCategoria(tx, entrada.categoriaId);
    const [conflito] = await tx.consultar(
      `select id from regras where padrao = ? and coalesce(direcao, '') = coalesce(?, '')
         and coalesce(tipo_conta, '') = coalesce(?, '') and id <> ?`,
      [regra.padrao, regra.direcao, regra.tipoConta, id],
    );
    if (conflito) throw new ErroCategoria('Já existe outra regra com esse texto e esses filtros.');
    await tx.executar(`update regras set padrao = ?, direcao = ?, tipo_conta = ?, categoria_id = ?, origem = 'usuario' where id = ?`, [
      regra.padrao,
      regra.direcao,
      regra.tipoConta,
      entrada.categoriaId,
      id,
    ]);
    return categorizar(tx);
  });
}

export async function apagarRegra(banco: BancoDoSubprojeto, id: number): Promise<number> {
  return banco.transacao(async (tx) => {
    const n = await tx.executar('delete from regras where id = ?', [id]);
    if (n === 0) throw new ErroCategoria('Regra não encontrada.');
    return categorizar(tx);
  });
}

// ---------- Contas ----------

export async function listarContas(banco: ExecutorDoSubprojeto): Promise<InfoDaConta[]> {
  const linhas = await banco.consultar<{ id: number; nome: string; tipo: TipoConta; moeda: string; final: string | null; n: number }>(
    `select c.id, c.nome, c.tipo, c.moeda, c.final,
            (select count(*) from lancamentos l where l.conta_id = c.id and l.duplicado_de is null) as n
     from contas c order by c.tipo, c.nome`,
  );
  return linhas.map((r) => ({ id: Number(r.id), nome: r.nome, tipo: r.tipo, moeda: r.moeda, final: r.final, lancamentos: Number(r.n) }));
}

export async function renomearConta(banco: ExecutorDoSubprojeto, id: number, bruto: string): Promise<void> {
  const nome = bruto.replace(/\s+/g, ' ').trim();
  if (nome.length < 2 || nome.length > 40) throw new ErroCategoria('O nome precisa ter de 2 a 40 caracteres.');
  const n = await banco.executar('update contas set nome = ? where id = ?', [nome, id]);
  if (n === 0) throw new ErroCategoria('Conta não encontrada.');
}
