/**
 * Migrações do banco do finance (arquivo `myboard-finance`), na regra do banco principal: só se
 * acrescenta no fim, e uma migração publicada nunca muda.
 *
 * A 1 é o esquema do Jatobá (migrações 0002 a 0010 do Postgres) já no formato final, sem o que
 * era só do servidor: sessões, estado do login e sugestões da IA. Datas são texto 'AAAA-MM-DD';
 * o mês de competência é 'AAAA-MM-01'; instantes são ISO 8601 em UTC; valores em centavos.
 * Sem UPSERT, RETURNING e funções de janela: o SQLite do Android 8 não tem.
 */

const DIA = (coluna: string) => `${coluna} glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`;
const AGORA = `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;
const BOOL = (coluna: string) => `${coluna} integer not null default 0 check (${coluna} in (0, 1))`;

const CATEGORIAS: readonly [string, 'despesa' | 'receita' | 'movimentacao', number][] = [
  ['Moradia', 'despesa', 10],
  ['Contas da casa', 'despesa', 20],
  ['Mercado', 'despesa', 30],
  ['Restaurantes e delivery', 'despesa', 40],
  ['Transporte', 'despesa', 50],
  ['Saúde', 'despesa', 60],
  ['Educação', 'despesa', 70],
  ['Lazer', 'despesa', 80],
  ['Assinaturas', 'despesa', 90],
  ['Compras', 'despesa', 100],
  ['Vestuário', 'despesa', 110],
  ['Cuidados pessoais', 'despesa', 120],
  ['Pets', 'despesa', 130],
  ['Viagens', 'despesa', 140],
  ['Impostos e taxas', 'despesa', 150],
  ['Presentes e doações', 'despesa', 160],
  ['Outros', 'despesa', 170],
  ['Salário', 'receita', 210],
  ['Rendimentos', 'receita', 220],
  ['Reembolsos', 'receita', 230],
  ['Outras receitas', 'receita', 240],
  ['Transferência entre contas', 'movimentacao', 310],
  ['Pagamento de fatura', 'movimentacao', 320],
  ['Aporte em investimento', 'movimentacao', 330],
  ['Resgate de investimento', 'movimentacao', 340],
];

/** Regras do sistema: "se a descrição contém o padrão, use a categoria". */
const REGRAS: readonly [string, 'saida' | 'entrada', 'conta' | 'cartao' | null, string][] = [
  ['FATURA', 'saida', 'conta', 'Pagamento de fatura'],
  ['PAGAMENTO', 'entrada', 'cartao', 'Pagamento de fatura'],
  ['CDB', 'saida', null, 'Aporte em investimento'],
  ['APLICACAO', 'saida', null, 'Aporte em investimento'],
  ['INVESTIMENTO', 'saida', null, 'Aporte em investimento'],
  ['CDB', 'entrada', null, 'Resgate de investimento'],
  ['RESGATE', 'entrada', null, 'Resgate de investimento'],
  ['SALARIO', 'entrada', null, 'Salário'],
  ['RENDIMENTO', 'entrada', null, 'Rendimentos'],
  ['IOF', 'saida', null, 'Impostos e taxas'],
  ['ANUIDADE', 'saida', null, 'Impostos e taxas'],
  ['TARIFA', 'saida', null, 'Impostos e taxas'],
];

const texto = (v: string | null) => (v === null ? 'null' : `'${v.replaceAll("'", "''")}'`);

export const MIGRACOES: readonly string[] = [
  `
  -- Contas e cartões. Do número da conta, guarda só os 4 últimos dígitos e um hash para reconhecê-la.
  create table contas (
    id integer primary key,
    tipo text not null check (tipo in ('conta', 'cartao')),
    origem text not null,
    chave_hash text not null,
    final text,
    nome text not null check (length(trim(nome)) > 0),
    moeda text not null,
    criada_em text not null default ${AGORA},
    unique (origem, chave_hash)
  );

  -- Cada arquivo importado.
  create table importacoes (
    id integer primary key,
    conta_id integer not null references contas (id),
    arquivo text not null,
    arquivo_sha256 text not null,
    formato text not null,
    primeira_data text check (primeira_data is null or ${DIA('primeira_data')}),
    ultima_data text check (ultima_data is null or ${DIA('ultima_data')}),
    total integer not null,
    novos integer not null,
    repetidos integer not null,
    avisos text not null default '[]',
    criada_em text not null default ${AGORA}
  );
  create index importacoes_sha256 on importacoes (arquivo_sha256);

  -- apelidos: lista JSON de nomes pelos quais a categoria também é reconhecida (renomear guarda o antigo).
  create table categorias (
    id integer primary key,
    nome text not null unique check (length(trim(nome)) > 0),
    tipo text not null check (tipo in ('despesa', 'receita', 'movimentacao')),
    posicao integer not null,
    apelidos text not null default '[]'
  );

  create table regras (
    id integer primary key,
    padrao text not null check (length(padrao) > 0),
    direcao text check (direcao in ('saida', 'entrada')),
    tipo_conta text check (tipo_conta in ('conta', 'cartao')),
    categoria_id integer not null references categorias (id) on delete cascade,
    origem text not null check (origem in ('sistema', 'usuario')),
    criada_em text not null default ${AGORA}
  );
  -- Uma regra por padrão, direção e tipo de conta (nulo conta como valor).
  create unique index regras_unica on regras (padrao, coalesce(direcao, ''), coalesce(tipo_conta, ''));

  -- Lançamentos. A impressão digital impede o mesmo lançamento de entrar duas vezes.
  -- mes: o de competência (no cartão do C6, o do vencimento da fatura).
  -- duplicado_de: cópia confirmada de outro; fica para barrar reimportações, mas sai de listas e somas.
  -- suspeito_de: possível cópia (mesma conta, data e valor, texto diferente), esperando decisão.
  -- estorno_de: a compra que este estorno devolve, de quem ele herdou a categoria.
  create table lancamentos (
    id integer primary key,
    conta_id integer not null references contas (id),
    importacao_id integer not null references importacoes (id),
    impressao text not null,
    id_externo text,
    data text not null check (${DIA('data')}),
    mes text not null check (${DIA('mes')} and substr(mes, 9) = '01'),
    valor integer not null,
    descricao text not null,
    tipo text not null,
    parcela_atual integer,
    parcela_total integer,
    final_cartao text,
    categoria_do_banco text,
    valor_estrangeiro integer,
    moeda_estrangeira text,
    cotacao text,
    descricao_limpa text,
    categoria_id integer references categorias (id) on delete set null,
    origem_categoria text check (origem_categoria in ('manual', 'regra', 'banco', 'estorno', 'ia')),
    regra_id integer references regras (id) on delete set null,
    ${BOOL('revisado')},
    duplicado_de integer references lancamentos (id) on delete set null,
    suspeito_de integer references lancamentos (id) on delete set null,
    estorno_de integer references lancamentos (id) on delete set null,
    criado_em text not null default ${AGORA},
    unique (conta_id, impressao)
  );
  create index lancamentos_conta_data on lancamentos (conta_id, data);
  create index lancamentos_data on lancamentos (data);
  create index lancamentos_mes on lancamentos (mes);
  create index lancamentos_categoria on lancamentos (categoria_id);
  create index lancamentos_a_revisar on lancamentos (data) where revisado = 0;
  create index lancamentos_suspeitos on lancamentos (suspeito_de) where suspeito_de is not null;

  create table metas (
    id integer primary key,
    nome text not null check (length(trim(nome)) > 0),
    alvo integer not null check (alvo > 0),
    prazo text check (prazo is null or ${DIA('prazo')}),
    ${BOOL('arquivada')},
    criada_em text not null default ${AGORA}
  );

  -- Quanto foi guardado (positivo) ou retirado (negativo) de cada meta: à mão ou um aporte/resgate do
  -- extrato (lancamento_id), que só pode estar ligado a uma meta.
  create table movimentos_meta (
    id integer primary key,
    meta_id integer not null references metas (id) on delete cascade,
    data text not null check (${DIA('data')}),
    valor integer not null check (valor <> 0),
    nota text,
    ${BOOL('inicial')},
    lancamento_id integer unique references lancamentos (id) on delete cascade,
    criado_em text not null default ${AGORA}
  );
  create index movimentos_meta_meta on movimentos_meta (meta_id, data);

  -- Estabelecimentos marcados como "não é assinatura".
  create table assinaturas_ignoradas (
    chave text primary key not null,
    nome text not null,
    criada_em text not null default ${AGORA}
  );

  insert into categorias (nome, tipo, posicao, apelidos) values
  ${CATEGORIAS.map(([nome, tipo, posicao]) => `(${texto(nome)}, '${tipo}', ${posicao}, ${texto(JSON.stringify([nome]))})`).join(',\n  ')};

  insert into regras (padrao, direcao, tipo_conta, categoria_id, origem) values
  ${REGRAS.map(
    ([padrao, direcao, tipoConta, categoria]) =>
      `(${texto(padrao)}, '${direcao}', ${texto(tipoConta)}, (select id from categorias where nome = ${texto(categoria)}), 'sistema')`,
  ).join(',\n  ')};
  `,
];
