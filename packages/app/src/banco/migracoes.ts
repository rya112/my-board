/**
 * Migrações do banco do aparelho. A versão aplicada fica em `PRAGMA user_version`.
 *
 * Regras:
 * - Só se acrescenta migração no fim da lista; uma migração publicada nunca muda.
 * - Cada uma roda numa transação junto com a troca da versão: ou entra inteira, ou nada.
 * - Datas: dias como texto 'AAAA-MM-DD' no fuso do aparelho; instantes como ISO 8601 em UTC.
 * - Sem STRICT: o Android 8 traz um SQLite antigo. Os tipos são garantidos por CHECK.
 */
import type { Banco } from './banco.ts';

const DIA = (coluna: string) => `${coluna} glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`;

export const MIGRACOES: readonly string[] = [
  // 1: tarefas, livro de conclusões, ideias e configurações.
  `
  create table tarefas (
    id text primary key not null,
    titulo text not null check (length(trim(titulo)) > 0),
    notas text,
    esforco text not null default 'M' check (esforco in ('P', 'M', 'G')),
    prazo text check (prazo is null or ${DIA('prazo')}),
    recorrencia text,
    origem text not null default 'manual',
    estado text not null default 'aberta' check (estado in ('aberta', 'concluida', 'removida')),
    criada_em text not null,
    atualizada_em text not null
  );
  create index tarefas_estado_prazo on tarefas (estado, prazo);

  create table conclusoes (
    id text primary key not null,
    tarefa_id text not null references tarefas (id) on delete restrict,
    data_ocorrencia text check (data_ocorrencia is null or ${DIA('data_ocorrencia')}),
    dia text not null check (${DIA('dia')}),
    tipo text not null default 'concluida' check (tipo in ('concluida', 'desfeita')),
    registrada_em text not null
  );
  create index conclusoes_tarefa on conclusoes (tarefa_id);
  create index conclusoes_dia on conclusoes (dia);
  create trigger conclusoes_somente_insercao before update on conclusoes
  begin
    select raise(abort, 'conclusoes só aceita inserção');
  end;
  create trigger conclusoes_sem_exclusao before delete on conclusoes
  begin
    select raise(abort, 'conclusoes só aceita inserção');
  end;

  create table ideias (
    id text primary key not null,
    texto text not null check (length(trim(texto)) > 0),
    origem text not null default 'manual',
    criada_em text not null
  );

  create table configuracoes (
    chave text primary key not null,
    valor text not null check (json_valid(valor)),
    atualizada_em text not null
  );
  `,
  // 2: livro-razão do XP (#14). Só inserção: desfazer uma conclusão é um estorno, nunca um apagar.
  // motivo: 'conclusao' ou 'estorno' (mais tarde, missões e resgates). Sem CHECK no motivo,
  // para os próximos não pedirem a tabela refeita.
  `
  create table xp_lancamentos (
    id text primary key not null,
    tarefa_id text references tarefas (id) on delete restrict,
    ocorrencia text check (ocorrencia is null or ${DIA('ocorrencia')}),
    dia text not null check (${DIA('dia')}),
    pontos integer not null check (typeof(pontos) = 'integer'),
    motivo text not null check (length(motivo) > 0),
    regra text,
    registrado_em text not null
  );
  create index xp_lancamentos_dia on xp_lancamentos (dia);
  create index xp_lancamentos_tarefa on xp_lancamentos (tarefa_id, ocorrencia);
  create trigger xp_lancamentos_somente_insercao before update on xp_lancamentos
  begin
    select raise(abort, 'xp_lancamentos só aceita inserção');
  end;
  create trigger xp_lancamentos_sem_exclusao before delete on xp_lancamentos
  begin
    select raise(abort, 'xp_lancamentos só aceita inserção');
  end;
  `,
  // 3: semanas fechadas (#15). Gravadas quando a semana termina, com o resultado de então:
  // mudar as férias ou as metas depois não reescreve o passado.
  `
  create table semanas (
    inicio text primary key not null check (${DIA('inicio')}),
    estado text not null check (estado in ('cumprida', 'nao-cumprida', 'congelada')),
    metas text not null check (json_valid(metas)),
    fechada_em text not null
  );
  create trigger semanas_somente_insercao before update on semanas
  begin
    select raise(abort, 'semanas só aceita inserção');
  end;
  create trigger semanas_sem_exclusao before delete on semanas
  begin
    select raise(abort, 'semanas só aceita inserção');
  end;
  `,
  // 4: resgates da loja de recompensas (#16). Um resgate é um lançamento negativo no livro do
  // XP (motivo 'resgate', sem tarefa); a descrição guarda o nome da recompensa naquele dia.
  `
  alter table xp_lancamentos add column descricao text;
  `,
  // 5: missões semanais (#17). Marcar é um lançamento 'missao' (ocorrencia = a segunda-feira
  // da semana); desmarcar, um 'missao-estorno'. missao_id liga as marcações à missão.
  `
  alter table xp_lancamentos add column missao_id text;
  create index xp_lancamentos_missao on xp_lancamentos (missao_id, ocorrencia);
  `,
];

/**
 * Backups de versões anteriores do banco, convertidos para a atual. Cada passo leva da versão
 * N para a N+1; uma versão sem passo aqui não se converte.
 */
export type Conversoes = Readonly<
  Record<number, (tabelas: Readonly<Record<string, readonly unknown[]>>) => Record<string, readonly unknown[]>>
>;

const CONVERSOES: Conversoes = {
  // 1 → 2: o livro do XP começa vazio (as conclusões antigas não rendem XP retroativo).
  1: (tabelas) => ({ ...tabelas, xp_lancamentos: [] }),
  // 2 → 3: nenhuma semana fechada; a contagem começa quando a semana for ligada.
  2: (tabelas) => ({ ...tabelas, semanas: [] }),
  // 3 → 4: a coluna nova (descricao) fica vazia nos lançamentos antigos.
  3: (tabelas) => tabelas,
  // 4 → 5: nenhuma missão marcada (a coluna missao_id fica vazia nos lançamentos antigos).
  4: (tabelas) => tabelas,
};

/** O backup no formato da versão `para`, ou o motivo de não dar. */
export function converterBackup<T extends { esquema: number; tabelas: Readonly<Record<string, readonly unknown[]>> }>(
  conteudo: T,
  para: number,
  conversoes: Conversoes = CONVERSOES,
): T {
  if (conteudo.esquema > para)
    throw new Error('Este backup foi feito por uma versão mais nova do My Board. Atualize o app para restaurar.');
  let atual = conteudo;
  for (let v = conteudo.esquema; v < para; v++) {
    const passo = conversoes[v];
    if (!passo) throw new Error(`Este backup usa o banco na versão ${conteudo.esquema}, que este app não sabe converter.`);
    atual = { ...atual, esquema: v + 1, tabelas: passo(atual.tabelas) };
  }
  return atual;
}

export class BancoMaisNovo extends Error {
  readonly versao: number;
  constructor(versao: number) {
    super(`O banco está na versão ${versao}, mais nova que este app. Atualize o app.`);
    this.versao = versao;
  }
}

/** Aplica as migrações pendentes. Devolve a versão antes e depois. */
export async function migrar(banco: Banco, migracoes: readonly string[] = MIGRACOES): Promise<{ de: number; para: number }> {
  const [linha] = await banco.consultar<{ user_version: number }>('pragma user_version');
  const de = Number(linha?.user_version ?? 0);
  if (de > migracoes.length) throw new BancoMaisNovo(de);

  for (let versao = de + 1; versao <= migracoes.length; versao++) {
    const sql = migracoes[versao - 1] ?? '';
    await banco.transacao(async (tx) => {
      await tx.script(sql);
      // Número vindo da própria lista, não de entrada externa.
      await tx.script(`pragma user_version = ${versao}`);
    });
  }
  return { de, para: migracoes.length };
}
