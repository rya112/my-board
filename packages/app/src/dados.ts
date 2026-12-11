import {
  AGENDA_PADRAO,
  AVISOS_PADRAO,
  aoSalvarSemana,
  type ConclusaoDoDia,
  type ConfigAgenda,
  type ConfigAvisos,
  type ConfigBackup,
  type ConfigIa,
  type ConfigRotina,
  type ConfigSemana,
  type ConfigXp,
  type ConteudoBackup,
  calcularXp,
  type Ideia,
  inicioDaSemana,
  type LinhaBackup,
  lerConfigAgenda,
  lerConfigAvisos,
  lerConfigBackup,
  lerConfigIa,
  lerConfigRotina,
  lerConfigSemana,
  lerConfigXp,
  lerMissoes,
  lerRecompensas,
  type Missao,
  motivoParaNaoResgatar,
  ocorreEm,
  type Proposta,
  pedidosHoje,
  type Recompensa,
  type Recorrencia,
  type RepositorioIdeias,
  type RepositorioTarefas,
  type Resgate,
  ROTINA_PADRAO,
  type SemanaFechada,
  somarDias,
  somarPedido,
  validarConfigAvisos,
  validarConfigIa,
  validarConfigSemana,
  validarConfigXp,
  validarMissoes,
  validarRecompensas,
  validarRotina,
  type XpDaConclusao,
  xpDaMissao,
} from '@my-board/core';
import type { RepositorioConfiguracoes } from './banco/configuracoes.ts';
import { converterBackup, MIGRACOES } from './banco/migracoes.ts';
import type { RepositorioSemanas } from './banco/semanas.ts';
import { CHAVE_XP, type RepositorioXp, type ResumoXp } from './banco/xp.ts';
import { tarefaDaProposta } from './captura.ts';
import type { Hoje, Tarefa } from './tipos.ts';

/**
 * O que a tela Hoje usa. No aparelho, vem do SQLite (`dadosDoRepositorio`); no navegador,
 * durante o desenvolvimento, de uma lista em memória com exemplos.
 *
 * Mexer numa tarefa que já não está aberta (ou reabrir uma que está) é erro: a tela recarrega.
 */
export interface Dados {
  hoje(): Promise<Hoje>;
  criar(nova: { titulo: string; prazo: string | null }): Promise<void>;
  /** Devolve o XP que a conclusão rendeu (#14); `null` com o XP desligado. */
  concluir(id: string): Promise<XpDaConclusao | null>;
  /** Sem `prazo`, adia para amanhã. */
  adiar(id: string, prazo?: string): Promise<void>;
  editar(id: string, mudancas: { titulo?: string; prazo?: string | null }): Promise<void>;
  remover(id: string): Promise<void>;
  /** Desfaz uma conclusão ou remoção. */
  reabrir(id: string): Promise<void>;
  /**
   * Grava uma proposta já confirmada: vira tarefa ou ideia. `origem` marca de onde veio a
   * tarefa (padrão: 'captura'; uma sugestão de subprojeto, o id dele, como 'finance').
   */
  confirmar(proposta: Proposta, origem?: string): Promise<void>;
  /** As mais recentes primeiro. */
  ideias(): Promise<Ideia[]>;
  removerIdeia(id: string): Promise<void>;
  /** Horários dos lembretes e férias (#38). */
  avisos(): Promise<ConfigAvisos>;
  /** Recusa (com a mensagem para a tela) uma configuração inválida. */
  salvarAvisos(config: ConfigAvisos): Promise<void>;
  /** Backup (#39): todas as tabelas, para cifrar e guardar. */
  exportar(): Promise<ConteudoBackup>;
  /** Troca tudo pelo conteúdo do backup; se algo for recusado, nada muda. */
  restaurar(conteudo: ConteudoBackup): Promise<void>;
  /** Lembrete e data do último backup; na primeira leitura, marca o começo da contagem. */
  configBackup(): Promise<ConfigBackup>;
  salvarConfigBackup(config: ConfigBackup): Promise<void>;
  /** Captura com IA (#41): ligada e limite diário. A chave não fica aqui, fica no cofre do Android. */
  configIa(): Promise<ConfigIa>;
  /** Recusa (com a mensagem para a tela) um limite inválido. */
  salvarConfigIa(config: ConfigIa): Promise<void>;
  pedidosIaHoje(): Promise<number>;
  registrarPedidoIa(): Promise<void>;
  /** Agenda do aparelho (#11): ligada e calendários de fora. Os eventos não passam por aqui. */
  configAgenda(): Promise<ConfigAgenda>;
  salvarConfigAgenda(config: ConfigAgenda): Promise<void>;
  /** Rotina (#12): ligada e os blocos. Os eventos ficam no calendário "Rotina" do aparelho. */
  configRotina(): Promise<ConfigRotina>;
  /** Recusa (com a mensagem para a tela) um bloco inválido. */
  salvarConfigRotina(config: ConfigRotina): Promise<void>;
  /** Motor de XP (#14). */
  configXp(): Promise<ConfigXp>;
  /** Recusa (com a mensagem para a tela) uma configuração inválida. */
  salvarConfigXp(config: ConfigXp): Promise<void>;
  /** O saldo de XP de hoje e o total, pelo livro-razão. */
  saldoXp(): Promise<{ hoje: number; total: number }>;
  /** Semana cumprida (#15): metas, aviso de domingo, pausas. */
  configSemana(): Promise<ConfigSemana>;
  /** Recusa (com a mensagem para a tela) uma configuração inválida; ligar marca o começo da contagem. */
  salvarConfigSemana(config: ConfigSemana): Promise<void>;
  /** As conclusões que valem (não desfeitas) entre dois dias, inclusive, com o título da tarefa. */
  conclusoesEntre(de: string, ate: string): Promise<ConclusaoDoDia[]>;
  /** As semanas já fechadas, da mais antiga para a mais nova. */
  semanasFechadas(): Promise<SemanaFechada[]>;
  /** Grava semanas que terminaram; uma já fechada não muda. */
  fecharSemanas(semanas: readonly SemanaFechada[]): Promise<void>;
  /** Progresso (#16): XP ganho (o nível), saldo para a loja e o ganho entre dois dias. */
  resumoXp(de: string, ate: string): Promise<ResumoXp>;
  /** A loja de recompensas definidas pela pessoa. */
  recompensas(): Promise<Recompensa[]>;
  /** Recusa (com a mensagem para a tela) uma lista inválida. */
  salvarRecompensas(lista: readonly Recompensa[]): Promise<void>;
  /** Gasta o XP da recompensa (lançamento negativo); recusa se o saldo não cobrir. */
  resgatar(id: string): Promise<Resgate>;
  /** Os resgates, do mais novo para o mais antigo. */
  resgates(): Promise<Resgate[]>;
  /** Missões semanais (#17): as definidas nas configurações. */
  missoes(): Promise<Missao[]>;
  /** Recusa (com a mensagem para a tela) uma lista inválida. */
  salvarMissoes(lista: readonly Missao[]): Promise<void>;
  /** A semana atual (a segunda-feira) e os ids das missões marcadas nela. */
  missoesDaSemana(): Promise<{ semana: string; feitas: string[] }>;
  /** Marca na semana atual e lança o XP extra; devolve o XP lançado. */
  marcarMissao(id: string): Promise<number>;
  /** Desmarca na semana atual, estornando o XP. */
  desmarcarMissao(id: string): Promise<void>;
}

/** Chaves na tabela `configuracoes`. */
export const CHAVE_AVISOS = 'avisos';
export const CHAVE_BACKUP = 'backup';
export const CHAVE_IA = 'ia';
export const CHAVE_USO_IA = 'ia-uso';
export const CHAVE_AGENDA = 'agenda';
export const CHAVE_ROTINA = 'rotina';
export const CHAVE_SEMANA = 'semana';
export const CHAVE_RECOMPENSAS = 'recompensas';
export const CHAVE_MISSOES = 'missoes';
export { CHAVE_XP };

const ESQUEMA_ATUAL = MIGRACOES.length;

function exigirConfigXpValida(config: ConfigXp): void {
  const erro = validarConfigXp(config);
  if (erro) throw new Error(erro);
}

function exigirMissoesValidas(lista: readonly Missao[]): void {
  const erro = validarMissoes(lista);
  if (erro) throw new Error(erro);
}

function exigirRecompensasValidas(lista: readonly Recompensa[]): void {
  const erro = validarRecompensas(lista);
  if (erro) throw new Error(erro);
}

function exigirConfigSemanaValida(config: ConfigSemana): void {
  const erro = validarConfigSemana(config);
  if (erro) throw new Error(erro);
}

function exigirConfigValida(config: ConfigAvisos): void {
  const erro = validarConfigAvisos(config);
  if (erro) throw new Error(erro);
}

function exigirRotinaValida(config: ConfigRotina): void {
  const erro = validarRotina(config.blocos);
  if (erro) throw new Error(erro);
}

function exigirConfigIaValida(config: ConfigIa): void {
  const erro = validarConfigIa(config);
  if (erro) throw new Error(erro);
}

type Estado = 'aberta' | 'concluida' | 'removida';

interface Registro {
  /** Numa recorrente, `prazo` é a primeira ocorrência. */
  tarefa: Tarefa;
  estado: Estado;
  feitaEm: string | null;
  /** Recorrentes: os dias com a ocorrência concluída. */
  ocorrenciasFeitas: Set<string>;
  /** Instante ISO de criação (para a regra anti-farm do XP). */
  criadaEm: string;
}

/** Um lançamento do livro-razão do XP, como a tabela `xp_lancamentos`. */
interface Lancamento {
  id: string;
  /** `null` num resgate. */
  tarefa_id: string | null;
  ocorrencia: string | null;
  dia: string;
  pontos: number;
  motivo: string;
  regra: string | null;
  registrado_em: string;
  /** O nome da recompensa, num resgate; o da missão, numa missão. */
  descricao?: string | null;
  /** Numa missão (#17). */
  missao_id?: string | null;
}

/** Os exemplos e o que vem sem data: criados há muito tempo, para a regra anti-farm não valer. */
const CRIADA_ANTES = '2000-01-01T00:00:00.000Z';

const ehRecorrente = (t: Tarefa): t is Tarefa & { recorrencia: Recorrencia; prazo: string } => Boolean(t.recorrencia) && t.prazo !== null;

const porPrazo = (a: Tarefa, b: Tarefa) => (a.prazo ?? '').localeCompare(b.prazo ?? '');

/** Tarefas em memória: somem ao fechar o app. `dia` diz que dia é hoje; `agora`, o instante. */
export function dadosEmMemoria(dia: () => string, iniciais: readonly Tarefa[] = [], agora: () => Date = () => new Date()): Dados {
  const registros = new Map<string, Registro>(
    iniciais.map((t) => [
      t.id,
      { tarefa: t, estado: 'aberta', feitaEm: null, ocorrenciasFeitas: new Set<string>(), criadaEm: CRIADA_ANTES },
    ]),
  );
  let livroXp: Lancamento[] = [];
  let configXp = lerConfigXp(undefined);
  const somaXp = (filtro: (l: Lancamento) => boolean) => livroXp.filter(filtro).reduce((n, l) => n + l.pontos, 0);

  function lancarXp(r: Registro, ocorrencia: string | null): XpDaConclusao | null {
    const hoje = dia();
    const instante = agora().toISOString();
    const xp = calcularXp({
      config: configXp,
      esforco: r.tarefa.esforco,
      titulo: r.tarefa.titulo,
      criadaEm: r.criadaEm,
      concluidaEm: instante,
      jaNoDia: somaXp((l) => l.dia === hoje && (l.motivo === 'conclusao' || l.motivo === 'estorno')),
    });
    if (xp) {
      livroXp.push({
        id: `xp-${++contador}`,
        tarefa_id: r.tarefa.id,
        ocorrencia,
        dia: hoje,
        pontos: xp.pontos,
        motivo: 'conclusao',
        regra: xp.regra,
        registrado_em: instante,
      });
    }
    return xp;
  }

  function estornarXp(tarefaId: string, ocorrencia: string | null): void {
    const daConclusao = (l: Lancamento) => l.tarefa_id === tarefaId && l.ocorrencia === ocorrencia;
    const saldo = somaXp(daConclusao);
    const ultima = livroXp.filter((l) => daConclusao(l) && l.motivo === 'conclusao').at(-1);
    if (saldo <= 0 || !ultima) return;
    livroXp.push({
      id: `xp-${++contador}`,
      tarefa_id: tarefaId,
      ocorrencia,
      dia: ultima.dia,
      pontos: -saldo,
      motivo: 'estorno',
      regra: null,
      registrado_em: agora().toISOString(),
    });
  }
  /** Ordem das conclusões das recorrentes, para "Feitas" sair na ordem em que foram feitas. */
  const ordemFeitas: { id: string; dia: string }[] = [];
  let listaIdeias: Ideia[] = [];
  let avisos = AVISOS_PADRAO;
  let backup: ConfigBackup | null = null;
  let ia = lerConfigIa(undefined);
  let usoIa: unknown;
  let agenda = AGENDA_PADRAO;
  let rotina = ROTINA_PADRAO;
  let semana = lerConfigSemana(undefined);
  let semanas: SemanaFechada[] = [];
  let recompensas: Recompensa[] = [];
  let missoes = lerMissoes(undefined);
  /** Ids das missões marcadas na semana que começa em `semana`. */
  const feitasNaSemana = (semana: string) => {
    const conta = new Map<string, number>();
    for (const l of livroXp) {
      if (l.ocorrencia !== semana || !l.missao_id) continue;
      if (l.motivo === 'missao') conta.set(l.missao_id, (conta.get(l.missao_id) ?? 0) + 1);
      if (l.motivo === 'missao-estorno') conta.set(l.missao_id, (conta.get(l.missao_id) ?? 0) - 1);
    }
    return [...conta].filter(([, n]) => n > 0).map(([id]) => id);
  };
  let contador = 0;

  function aberta(id: string): Registro {
    const r = registros.get(id);
    if (r?.estado !== 'aberta') throw new Error(`tarefa não está aberta: ${id}`);
    return r;
  }

  return {
    async hoje() {
      const hoje = dia();
      const ativas = [...registros.values()].filter((r) => r.estado === 'aberta');
      const abertas = ativas.map((r) => r.tarefa).filter((t) => !ehRecorrente(t));
      const recorrentes = ativas.filter((r) => ehRecorrente(r.tarefa));
      const deHoje = recorrentes
        .filter((r) => ehRecorrente(r.tarefa) && ocorreEm(r.tarefa.recorrencia, r.tarefa.prazo, hoje) && !r.ocorrenciasFeitas.has(hoje))
        .map((r) => ({ ...r.tarefa, prazo: hoje }));
      const feitasRecorrentes = ordemFeitas
        .filter((f) => f.dia === hoje && registros.get(f.id)?.ocorrenciasFeitas.has(hoje))
        .map((f) => ({ ...(registros.get(f.id) as Registro).tarefa, prazo: hoje }));
      return {
        dia: hoje,
        abertas: [...abertas.filter((t) => t.prazo !== null && t.prazo <= hoje), ...deHoje].sort(porPrazo),
        feitas: [
          ...[...registros.values()].filter((r) => r.estado === 'concluida' && r.feitaEm === hoje).map((r) => r.tarefa),
          ...feitasRecorrentes,
        ],
        semPrazo: abertas.filter((t) => t.prazo === null),
        proximas: abertas.filter((t) => t.prazo !== null && t.prazo > hoje).sort(porPrazo),
        recorrentes: recorrentes.map((r) => r.tarefa),
      };
    },
    async criar({ titulo, prazo }) {
      const id = `memoria-${++contador}`;
      registros.set(id, {
        tarefa: { id, titulo: titulo.trim(), esforco: 'M', prazo },
        estado: 'aberta',
        feitaEm: null,
        ocorrenciasFeitas: new Set(),
        criadaEm: agora().toISOString(),
      });
    },
    async confirmar(proposta) {
      if (proposta.tipo === 'ideia') {
        listaIdeias.unshift({ id: `ideia-${++contador}`, texto: proposta.titulo, criadaEm: new Date().toISOString() });
        return;
      }
      const { titulo, prazo = null, recorrencia = null } = tarefaDaProposta(proposta);
      const id = `memoria-${++contador}`;
      registros.set(id, {
        tarefa: { id, titulo, esforco: proposta.esforco, prazo, ...(recorrencia ? { recorrencia } : {}) },
        estado: 'aberta',
        feitaEm: null,
        ocorrenciasFeitas: new Set(),
        criadaEm: agora().toISOString(),
      });
    },
    async ideias() {
      return [...listaIdeias];
    },
    async avisos() {
      return avisos;
    },
    async salvarAvisos(config) {
      exigirConfigValida(config);
      avisos = config;
    },
    async configBackup() {
      backup ??= { ...lerConfigBackup(undefined), desde: dia() };
      return backup;
    },
    async salvarConfigBackup(config) {
      backup = config;
    },
    async configIa() {
      return ia;
    },
    async salvarConfigIa(config) {
      exigirConfigIaValida(config);
      ia = config;
    },
    async pedidosIaHoje() {
      return pedidosHoje(usoIa, dia());
    },
    async registrarPedidoIa() {
      usoIa = somarPedido(usoIa, dia());
    },
    async configAgenda() {
      return agenda;
    },
    async salvarConfigAgenda(config) {
      agenda = config;
    },
    async configRotina() {
      return rotina;
    },
    async salvarConfigRotina(config) {
      exigirRotinaValida(config);
      rotina = config;
    },
    async configXp() {
      return configXp;
    },
    async salvarConfigXp(config) {
      exigirConfigXpValida(config);
      configXp = config;
    },
    async saldoXp() {
      const hoje = dia();
      return { hoje: somaXp((l) => l.dia === hoje && l.motivo !== 'resgate'), total: somaXp(() => true) };
    },
    async configSemana() {
      return semana;
    },
    async salvarConfigSemana(config) {
      exigirConfigSemanaValida(config);
      semana = aoSalvarSemana(semana, config, dia());
    },
    async conclusoesEntre(de, ate) {
      const feitas: ConclusaoDoDia[] = [];
      for (const r of registros.values()) {
        if (r.estado === 'concluida' && r.feitaEm && de <= r.feitaEm && r.feitaEm <= ate)
          feitas.push({ dia: r.feitaEm, titulo: r.tarefa.titulo });
        for (const d of r.ocorrenciasFeitas) if (de <= d && d <= ate) feitas.push({ dia: d, titulo: r.tarefa.titulo });
      }
      return feitas;
    },
    async semanasFechadas() {
      return [...semanas].sort((a, b) => a.inicio.localeCompare(b.inicio));
    },
    async fecharSemanas(novas) {
      for (const s of novas) if (!semanas.some((x) => x.inicio === s.inicio)) semanas.push(s);
    },
    async resumoXp(de, ate) {
      const ganhou = (l: Lancamento) => l.motivo !== 'resgate';
      return {
        ganho: somaXp(ganhou),
        saldo: somaXp(() => true),
        periodo: somaXp((l) => ganhou(l) && l.dia >= de && l.dia <= ate),
      };
    },
    async recompensas() {
      return recompensas;
    },
    async salvarRecompensas(lista) {
      exigirRecompensasValidas(lista);
      recompensas = lista.map((r) => ({ ...r, nome: r.nome.trim() }));
    },
    async resgatar(id) {
      const r = recompensas.find((x) => x.id === id);
      if (!r) throw new Error('Essa recompensa não existe mais.');
      const motivo = motivoParaNaoResgatar(
        somaXp(() => true),
        r.custo,
      );
      if (motivo) throw new Error(motivo);
      const lancamento: Lancamento = {
        id: `xp-${++contador}`,
        tarefa_id: null,
        ocorrencia: null,
        dia: dia(),
        pontos: -r.custo,
        motivo: 'resgate',
        regra: null,
        registrado_em: agora().toISOString(),
        descricao: r.nome,
      };
      livroXp.push(lancamento);
      return { id: lancamento.id, dia: lancamento.dia, nome: r.nome, custo: r.custo };
    },
    async missoes() {
      return missoes;
    },
    async salvarMissoes(lista) {
      exigirMissoesValidas(lista);
      missoes = lista.map((m) => ({ ...m, nome: m.nome.trim() }));
    },
    async missoesDaSemana() {
      const semana = inicioDaSemana(dia());
      return { semana, feitas: feitasNaSemana(semana) };
    },
    async marcarMissao(id) {
      const m = missoes.find((x) => x.id === id);
      if (!m) throw new Error('Essa missão não existe mais.');
      const semana = inicioDaSemana(dia());
      if (feitasNaSemana(semana).includes(id)) throw new Error('Essa missão já foi marcada nesta semana.');
      const pontos = xpDaMissao(configXp, m);
      livroXp.push({
        id: `xp-${++contador}`,
        tarefa_id: null,
        ocorrencia: semana,
        dia: dia(),
        pontos,
        motivo: 'missao',
        regra: null,
        registrado_em: agora().toISOString(),
        descricao: m.nome,
        missao_id: id,
      });
      return pontos;
    },
    async desmarcarMissao(id) {
      const semana = inicioDaSemana(dia());
      const ultima = livroXp.filter((l) => l.missao_id === id && l.ocorrencia === semana && l.motivo === 'missao').at(-1);
      if (!ultima || !feitasNaSemana(semana).includes(id)) throw new Error('Essa missão não está marcada nesta semana.');
      livroXp.push({
        ...ultima,
        id: `xp-${++contador}`,
        pontos: -ultima.pontos,
        motivo: 'missao-estorno',
        registrado_em: agora().toISOString(),
      });
    },
    async resgates() {
      return livroXp
        .filter((l) => l.motivo === 'resgate')
        .map((l) => ({ id: l.id, dia: l.dia, nome: l.descricao ?? 'Recompensa', custo: -l.pontos }))
        .reverse();
    },
    // No navegador, o mesmo formato do banco, para testar o backup de ponta a ponta.
    async exportar() {
      const agora = new Date().toISOString();
      const tarefas: LinhaBackup[] = [];
      const xp: LinhaBackup[] = livroXp.map((l) => ({ ...l }));
      const conclusoes: LinhaBackup[] = [];
      for (const r of registros.values()) {
        const t = r.tarefa;
        tarefas.push({
          id: t.id,
          titulo: t.titulo,
          esforco: t.esforco,
          prazo: t.prazo,
          recorrencia: t.recorrencia ? JSON.stringify(t.recorrencia) : null,
          estado: r.estado,
          criada_em: r.criadaEm,
          atualizada_em: agora,
        });
        if (r.estado === 'concluida' && r.feitaEm) {
          conclusoes.push({ id: `c-${t.id}`, tarefa_id: t.id, dia: r.feitaEm, tipo: 'concluida', registrada_em: agora });
        }
        for (const dia of r.ocorrenciasFeitas) {
          conclusoes.push({ id: `c-${t.id}-${dia}`, tarefa_id: t.id, data_ocorrencia: dia, dia, tipo: 'concluida', registrada_em: agora });
        }
      }
      const configuracoes: LinhaBackup[] = [{ chave: CHAVE_AVISOS, valor: JSON.stringify(avisos), atualizada_em: agora }];
      if (backup) configuracoes.push({ chave: CHAVE_BACKUP, valor: JSON.stringify(backup), atualizada_em: agora });
      configuracoes.push({ chave: CHAVE_IA, valor: JSON.stringify(ia), atualizada_em: agora });
      configuracoes.push({ chave: CHAVE_AGENDA, valor: JSON.stringify(agenda), atualizada_em: agora });
      configuracoes.push({ chave: CHAVE_ROTINA, valor: JSON.stringify(rotina), atualizada_em: agora });
      configuracoes.push({ chave: CHAVE_XP, valor: JSON.stringify(configXp), atualizada_em: agora });
      configuracoes.push({ chave: CHAVE_SEMANA, valor: JSON.stringify(semana), atualizada_em: agora });
      configuracoes.push({ chave: CHAVE_RECOMPENSAS, valor: JSON.stringify(recompensas), atualizada_em: agora });
      configuracoes.push({ chave: CHAVE_MISSOES, valor: JSON.stringify(missoes), atualizada_em: agora });
      return {
        app: 'my-board',
        esquema: ESQUEMA_ATUAL,
        exportadoEm: agora,
        tabelas: {
          tarefas,
          conclusoes,
          xp_lancamentos: xp,
          semanas: semanas.map((s) => ({ inicio: s.inicio, estado: s.estado, metas: JSON.stringify(s.metas), fechada_em: agora })),
          ideias: listaIdeias.map((i) => ({ id: i.id, texto: i.texto, origem: 'manual', criada_em: i.criadaEm })),
          configuracoes,
        },
      };
    },
    async restaurar(original) {
      const conteudo = converterBackup(original, ESQUEMA_ATUAL);
      const texto = (v: unknown, campo: string) => {
        if (typeof v !== 'string') throw new Error(`Campo inválido no backup: ${campo}.`);
        return v;
      };
      const feitas = new Map<string, string | null>();
      const ocorrencias = new Map<string, Set<string>>();
      for (const c of conteudo.tabelas.conclusoes ?? []) {
        const tarefa = texto(c.tarefa_id, 'tarefa_id');
        feitas.set(tarefa, c.tipo === 'desfeita' ? null : texto(c.dia, 'dia'));
        if (typeof c.data_ocorrencia === 'string') {
          const dias = ocorrencias.get(tarefa) ?? new Set<string>();
          if (c.tipo === 'desfeita') dias.delete(c.data_ocorrencia);
          else dias.add(c.data_ocorrencia);
          ocorrencias.set(tarefa, dias);
        }
      }
      const novos = new Map<string, Registro>();
      for (const t of conteudo.tabelas.tarefas ?? []) {
        const id = texto(t.id, 'id');
        const estado = texto(t.estado ?? 'aberta', 'estado') as Estado;
        const esforco = texto(t.esforco ?? 'M', 'esforco') as Tarefa['esforco'];
        const prazo = t.prazo === null || t.prazo === undefined ? null : texto(t.prazo, 'prazo');
        const recorrencia = typeof t.recorrencia === 'string' ? (JSON.parse(t.recorrencia) as Recorrencia) : null;
        novos.set(id, {
          tarefa: { id, titulo: texto(t.titulo, 'titulo'), esforco, prazo, ...(recorrencia ? { recorrencia } : {}) },
          estado,
          feitaEm: recorrencia ? null : (feitas.get(id) ?? null),
          ocorrenciasFeitas: recorrencia ? (ocorrencias.get(id) ?? new Set()) : new Set(),
          criadaEm: typeof t.criada_em === 'string' ? t.criada_em : CRIADA_ANTES,
        });
      }
      const novoLivro: Lancamento[] = (conteudo.tabelas.xp_lancamentos ?? []).map((l) => ({
        id: texto(l.id, 'id'),
        tarefa_id: l.tarefa_id === null || l.tarefa_id === undefined ? null : texto(l.tarefa_id, 'tarefa_id'),
        ocorrencia: typeof l.ocorrencia === 'string' ? l.ocorrencia : null,
        dia: texto(l.dia, 'dia'),
        pontos: Number(l.pontos),
        motivo: texto(l.motivo, 'motivo'),
        regra: typeof l.regra === 'string' ? l.regra : null,
        registrado_em: texto(l.registrado_em, 'registrado_em'),
        descricao: typeof l.descricao === 'string' ? l.descricao : null,
        missao_id: typeof l.missao_id === 'string' ? l.missao_id : null,
      }));
      const novasSemanas: SemanaFechada[] = (conteudo.tabelas.semanas ?? []).map((l) => ({
        inicio: texto(l.inicio, 'inicio'),
        estado: texto(l.estado, 'estado') as SemanaFechada['estado'],
        metas: JSON.parse(texto(l.metas, 'metas')) as SemanaFechada['metas'],
      }));
      const novasIdeias = (conteudo.tabelas.ideias ?? []).map((i) => ({
        id: texto(i.id, 'id'),
        texto: texto(i.texto, 'texto'),
        criadaEm: texto(i.criada_em, 'criada_em'),
      }));
      const config = new Map((conteudo.tabelas.configuracoes ?? []).map((c) => [c.chave, JSON.parse(texto(c.valor, 'valor')) as unknown]));
      registros.clear();
      for (const [id, r] of novos) registros.set(id, r);
      ordemFeitas.length = 0;
      for (const [id, r] of novos) for (const d of r.ocorrenciasFeitas) ordemFeitas.push({ id, dia: d });
      listaIdeias = novasIdeias;
      avisos = lerConfigAvisos(config.get(CHAVE_AVISOS));
      backup = config.has(CHAVE_BACKUP) ? lerConfigBackup(config.get(CHAVE_BACKUP)) : null;
      ia = lerConfigIa(config.get(CHAVE_IA));
      usoIa = config.get(CHAVE_USO_IA);
      agenda = lerConfigAgenda(config.get(CHAVE_AGENDA));
      rotina = lerConfigRotina(config.get(CHAVE_ROTINA));
      configXp = lerConfigXp(config.get(CHAVE_XP));
      livroXp = novoLivro;
      semana = lerConfigSemana(config.get(CHAVE_SEMANA));
      semanas = novasSemanas;
      recompensas = lerRecompensas(config.get(CHAVE_RECOMPENSAS));
      missoes = lerMissoes(config.get(CHAVE_MISSOES));
    },
    async removerIdeia(id) {
      const i = listaIdeias.findIndex((x) => x.id === id);
      if (i < 0) throw new Error(`ideia não existe: ${id}`);
      listaIdeias.splice(i, 1);
    },
    async concluir(id) {
      const r = aberta(id);
      const t = r.tarefa;
      if (ehRecorrente(t)) {
        const hoje = dia();
        if (!ocorreEm(t.recorrencia, t.prazo, hoje) || r.ocorrenciasFeitas.has(hoje)) throw new Error(`sem ocorrência aberta hoje: ${id}`);
        r.ocorrenciasFeitas.add(hoje);
        ordemFeitas.push({ id, dia: hoje });
        return lancarXp(r, hoje);
      }
      r.estado = 'concluida';
      r.feitaEm = dia();
      return lancarXp(r, null);
    },
    async adiar(id, prazo) {
      const r = aberta(id);
      if (ehRecorrente(r.tarefa)) throw new Error(`recorrente não se adia: ${id}`);
      r.tarefa = { ...r.tarefa, prazo: prazo ?? somarDias(dia(), 1) };
    },
    async editar(id, mudancas) {
      const r = aberta(id);
      if (ehRecorrente(r.tarefa) && mudancas.prazo === null) throw new Error(`recorrente precisa do dia de início: ${id}`);
      r.tarefa = { ...r.tarefa, ...mudancas };
    },
    async remover(id) {
      aberta(id).estado = 'removida';
    },
    async reabrir(id) {
      const r = registros.get(id);
      if (r?.estado === 'aberta' && ehRecorrente(r.tarefa) && r.ocorrenciasFeitas.delete(dia())) {
        estornarXp(id, dia());
        return;
      }
      if (!r || r.estado === 'aberta') throw new Error(`tarefa já está aberta: ${id}`);
      if (r.estado === 'concluida') estornarXp(id, null);
      r.estado = 'aberta';
      r.feitaEm = null;
    },
  };
}

/** Exemplos para ver a tela funcionando no navegador, sem o banco do aparelho. */
export function tarefasDeExemplo(dia: string): Tarefa[] {
  return [
    { id: 'exemplo-1', titulo: 'Pagar a conta de luz', esforco: 'P', prazo: somarDias(dia, -1) },
    { id: 'exemplo-2', titulo: 'Estudar 1h', esforco: 'M', prazo: dia },
    { id: 'exemplo-3', titulo: 'Revisar a semana', esforco: 'M', prazo: dia },
    { id: 'exemplo-4', titulo: 'Ler um capítulo', esforco: 'P', prazo: null },
    { id: 'exemplo-5', titulo: 'Marcar dentista', esforco: 'P', prazo: somarDias(dia, 3) },
  ];
}

/** A tela Hoje sobre os repositórios do banco. */
export function dadosDoRepositorio(
  {
    tarefas: repo,
    ideias,
    configuracoes,
    backup,
    xp,
    semanas,
  }: {
    tarefas: RepositorioTarefas;
    ideias: RepositorioIdeias;
    configuracoes: RepositorioConfiguracoes;
    /** Exportar e restaurar o banco inteiro (banco/backup.ts). */
    backup: { exportar(): Promise<ConteudoBackup>; restaurar(conteudo: ConteudoBackup): Promise<void> };
    /** O livro-razão do XP: saldo, resumo e resgates (banco/xp.ts). */
    xp: RepositorioXp;
    /** Conclusões por período e semanas fechadas (banco/semanas.ts). */
    semanas: RepositorioSemanas;
  },
  dia: () => string,
): Dados {
  async function exigir<T>(resultado: Promise<T | null>, id: string): Promise<void> {
    if ((await resultado) === null) throw new Error(`tarefa fora do estado esperado: ${id}`);
  }
  return {
    async hoje() {
      const hoje = dia();
      const [doDia, feitas] = await Promise.all([repo.doDia(hoje), repo.feitasNoDia(hoje)]);
      return { dia: hoje, feitas, ...doDia };
    },
    async criar(nova) {
      await repo.criar({ ...nova, origem: 'manual' });
    },
    async concluir(id) {
      const feita = await repo.concluir(id);
      if (!feita) throw new Error(`tarefa fora do estado esperado: ${id}`);
      return feita.xp;
    },
    adiar: (id, prazo) => exigir(repo.adiar(id, prazo ?? somarDias(dia(), 1)), id),
    editar: (id, mudancas) => exigir(repo.editar(id, mudancas), id),
    remover: (id) => exigir(repo.remover(id), id),
    reabrir: (id) => exigir(repo.reabrir(id), id),
    async confirmar(proposta, origem) {
      if (proposta.tipo === 'ideia') await ideias.criar(proposta.titulo, 'captura');
      else await repo.criar({ ...tarefaDaProposta(proposta), ...(origem ? { origem } : {}) });
    },
    ideias: () => ideias.listar(),
    async removerIdeia(id) {
      if (!(await ideias.remover(id))) throw new Error(`ideia não existe: ${id}`);
    },
    avisos: async () => lerConfigAvisos(await configuracoes.ler(CHAVE_AVISOS)),
    async salvarAvisos(config) {
      exigirConfigValida(config);
      await configuracoes.gravar(CHAVE_AVISOS, config);
    },
    exportar: () => backup.exportar(),
    restaurar: (conteudo) => backup.restaurar(conteudo),
    async configBackup() {
      const gravado = await configuracoes.ler(CHAVE_BACKUP);
      const config = lerConfigBackup(gravado);
      if (config.desde) return config;
      const comInicio = { ...config, desde: dia() };
      await configuracoes.gravar(CHAVE_BACKUP, comInicio);
      return comInicio;
    },
    salvarConfigBackup: (config) => configuracoes.gravar(CHAVE_BACKUP, config),
    configIa: async () => lerConfigIa(await configuracoes.ler(CHAVE_IA)),
    async salvarConfigIa(config) {
      exigirConfigIaValida(config);
      await configuracoes.gravar(CHAVE_IA, config);
    },
    pedidosIaHoje: async () => pedidosHoje(await configuracoes.ler(CHAVE_USO_IA), dia()),
    async registrarPedidoIa() {
      await configuracoes.gravar(CHAVE_USO_IA, somarPedido(await configuracoes.ler(CHAVE_USO_IA), dia()));
    },
    configAgenda: async () => lerConfigAgenda(await configuracoes.ler(CHAVE_AGENDA)),
    salvarConfigAgenda: (config) => configuracoes.gravar(CHAVE_AGENDA, config),
    configRotina: async () => lerConfigRotina(await configuracoes.ler(CHAVE_ROTINA)),
    async salvarConfigRotina(config) {
      exigirRotinaValida(config);
      await configuracoes.gravar(CHAVE_ROTINA, config);
    },
    configXp: async () => lerConfigXp(await configuracoes.ler(CHAVE_XP)),
    async salvarConfigXp(config) {
      exigirConfigXpValida(config);
      await configuracoes.gravar(CHAVE_XP, config);
    },
    saldoXp: () => xp.saldo(dia()),
    configSemana: async () => lerConfigSemana(await configuracoes.ler(CHAVE_SEMANA)),
    async salvarConfigSemana(config) {
      exigirConfigSemanaValida(config);
      const antes = lerConfigSemana(await configuracoes.ler(CHAVE_SEMANA));
      await configuracoes.gravar(CHAVE_SEMANA, aoSalvarSemana(antes, config, dia()));
    },
    conclusoesEntre: (de, ate) => semanas.conclusoesEntre(de, ate),
    semanasFechadas: () => semanas.fechadas(),
    fecharSemanas: (lista) => semanas.fechar(lista),
    resumoXp: (de, ate) => xp.resumo(de, ate),
    recompensas: async () => lerRecompensas(await configuracoes.ler(CHAVE_RECOMPENSAS)),
    async salvarRecompensas(lista) {
      exigirRecompensasValidas(lista);
      await configuracoes.gravar(
        CHAVE_RECOMPENSAS,
        lista.map((r) => ({ ...r, nome: r.nome.trim() })),
      );
    },
    async resgatar(id) {
      const r = lerRecompensas(await configuracoes.ler(CHAVE_RECOMPENSAS)).find((x) => x.id === id);
      if (!r) throw new Error('Essa recompensa não existe mais.');
      return xp.resgatar(r);
    },
    resgates: () => xp.resgates(),
    missoes: async () => lerMissoes(await configuracoes.ler(CHAVE_MISSOES)),
    async salvarMissoes(lista) {
      exigirMissoesValidas(lista);
      await configuracoes.gravar(
        CHAVE_MISSOES,
        lista.map((m) => ({ ...m, nome: m.nome.trim() })),
      );
    },
    async missoesDaSemana() {
      const semana = inicioDaSemana(dia());
      return { semana, feitas: await xp.missoesFeitas(semana) };
    },
    async marcarMissao(id) {
      const m = lerMissoes(await configuracoes.ler(CHAVE_MISSOES)).find((x) => x.id === id);
      if (!m) throw new Error('Essa missão não existe mais.');
      return xp.marcarMissao(m, inicioDaSemana(dia()));
    },
    desmarcarMissao: (id) => xp.desmarcarMissao(id, inicioDaSemana(dia())),
  };
}
