/**
 * Schema `core` do My Board (#5). Finance e trip terão schemas próprios (#18).
 *
 * Datas: instantes em `timestamptz` (gravados em UTC); dias de calendário, como prazo e
 * ocorrência, em `date`, interpretados no fuso do usuário (America/Sao_Paulo).
 * Mudou algo aqui? Rode `npm run db:gerar -w @my-board/server` e versione a migração.
 */
import { sql } from 'drizzle-orm';
import { bigint, boolean, check, date, index, integer, jsonb, pgSchema, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const core = pgSchema('core');

export const esforco = core.enum('esforco', ['P', 'M', 'G']);
export const estadoTarefa = core.enum('estado_tarefa', ['aberta', 'concluida', 'removida']);
export const tipoConclusao = core.enum('tipo_conclusao', ['concluida', 'desfeita']);

const instante = (nome: string) => timestamp(nome, { withTimezone: true, mode: 'date' });

export const tarefas = core.table(
  'tarefas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    titulo: text('titulo').notNull(),
    notas: text('notas'),
    esforco: esforco('esforco').notNull().default('M'),
    prazo: date('prazo', { mode: 'string' }),
    /** Regra de recorrência; o formato chega com #13. */
    recorrencia: jsonb('recorrencia'),
    /** De onde veio: manual, bot, rotina, finance, trip… */
    origem: text('origem').notNull().default('manual'),
    estado: estadoTarefa('estado').notNull().default('aberta'),
    criadaEm: instante('criada_em').notNull().defaultNow(),
    atualizadaEm: instante('atualizada_em')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [check('tarefas_titulo_nao_vazio', sql`length(trim(${t.titulo})) > 0`), index('tarefas_estado_prazo_idx').on(t.estado, t.prazo)],
);

/** Livro de eventos: só aceita inserção (gatilho na migração 0001). Desfazer é um evento novo. */
export const conclusoes = core.table(
  'conclusoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tarefaId: uuid('tarefa_id')
      .notNull()
      .references(() => tarefas.id, { onDelete: 'restrict' }),
    /** Dia da ocorrência, para tarefas recorrentes. */
    dataOcorrencia: date('data_ocorrencia', { mode: 'string' }),
    tipo: tipoConclusao('tipo').notNull().default('concluida'),
    registradaEm: instante('registrada_em').notNull().defaultNow(),
  },
  (t) => [index('conclusoes_tarefa_idx').on(t.tarefaId)],
);

/** Livro-razão do XP: só aceita inserção. Estorno é um lançamento com pontos negativos. */
export const xpLancamentos = core.table(
  'xp_lancamentos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conclusaoId: uuid('conclusao_id').references(() => conclusoes.id, { onDelete: 'restrict' }),
    pontos: integer('pontos').notNull(),
    motivo: text('motivo').notNull(),
    registradoEm: instante('registrado_em').notNull().defaultNow(),
  },
  (t) => [check('xp_pontos_nao_zero', sql`${t.pontos} <> 0`), index('xp_registrado_idx').on(t.registradoEm)],
);

export const rotinas = core.table('rotinas', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull().unique(),
  /** Bloco da rotina; o formato chega com #12. */
  definicao: jsonb('definicao').notNull(),
  ativa: boolean('ativa').notNull().default(true),
  criadaEm: instante('criada_em').notNull().defaultNow(),
  atualizadaEm: instante('atualizada_em')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const configuracoes = core.table('configuracoes', {
  chave: text('chave').primaryKey(),
  valor: jsonb('valor').notNull(),
  atualizadaEm: instante('atualizada_em')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const estadoCaptura = core.enum('estado_captura', ['pendente', 'confirmada', 'descartada', 'expirada']);

/**
 * Mensagem livre aguardando o "Sim" (#7). A proposta fica aqui até ser confirmada,
 * descartada ou expirar (1 h); só então vira tarefa ou ideia.
 */
export const capturas = core.table(
  'capturas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chatId: bigint('chat_id', { mode: 'number' }).notNull(),
    /** Texto enviado, para o botão Editar devolver ao usuário. */
    texto: text('texto').notNull(),
    proposta: jsonb('proposta').notNull(),
    /** Quem montou a proposta: a IA ou a regra simples (sem chave, erro ou limite diário). */
    via: text('via').notNull(),
    estado: estadoCaptura('estado').notNull().default('pendente'),
    criadaEm: instante('criada_em').notNull().defaultNow(),
    resolvidaEm: instante('resolvida_em'),
  },
  (t) => [check('capturas_via_valida', sql`${t.via} in ('ia', 'simples')`), index('capturas_criada_idx').on(t.criadaEm)],
);

/** Entrada de ideias: o que não é tarefa nem compromisso (#7). */
export const ideias = core.table('ideias', {
  id: uuid('id').primaryKey().defaultRandom(),
  texto: text('texto').notNull(),
  origem: text('origem').notNull().default('manual'),
  criadaEm: instante('criada_em').notNull().defaultNow(),
});

/**
 * Avisos agendados já enviados (#8): um por tipo, dia e chat. A chave primária é a trava:
 * reiniciar o app, ou dois processos ao mesmo tempo, não repete o resumo da manhã.
 */
export const avisosEnviados = core.table(
  'avisos_enviados',
  {
    tipo: text('tipo').notNull(),
    dia: date('dia', { mode: 'string' }).notNull(),
    chatId: bigint('chat_id', { mode: 'number' }).notNull(),
    enviadoEm: instante('enviado_em').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tipo, t.dia, t.chatId] }), check('avisos_tipo_valido', sql`${t.tipo} in ('manha', 'noite')`)],
);
