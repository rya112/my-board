/**
 * Os subprojetos dentro do app (#18): quais existem, quais estão ligados, o banco de cada um,
 * o que aparece na tela Hoje e o bloco de cada um no backup. Desenho em docs/subprojetos.md.
 */
import {
  type CardDoHoje,
  type ConfigSubprojetos,
  type DescricaoSubprojeto,
  type IdSubprojeto,
  idDaSugestao,
  lerConfigSubprojetos,
  ligarSubprojeto,
  MAX_CARDS_POR_SUBPROJETO,
  type ModuloSubprojeto,
  marcarVista,
  type Proposta,
  problemasDoModulo,
  type Saude,
  type Subprojeto,
  sugestoesPendentes,
  type TarefaSugerida,
} from '@my-board/core';
import { MODULO_FINANCE } from '@my-board/finance';
import type { BancoDeSubprojeto } from './banco/backup.ts';
import type { Banco } from './banco/banco.ts';

/** Chave na tabela `configuracoes` (vai no backup junto com o resto). */
export const CHAVE_SUBPROJETOS = 'subprojetos';

/** Os subprojetos que este app traz, cada um com o módulo do próprio pacote. O trip (#20) entra depois. */
export const MODULOS: readonly ModuloSubprojeto[] = [MODULO_FINANCE];

/** O nome do arquivo do banco de um subprojeto no aparelho. */
export const nomeDoBanco = (id: IdSubprojeto) => `myboard-${id}`;

export interface CardDeSubprojeto {
  readonly subprojeto: DescricaoSubprojeto;
  readonly card: CardDoHoje;
}

export interface SugestaoDeSubprojeto {
  /** Único entre os subprojetos (`finance:fechar-mes:2026-12`). */
  readonly id: string;
  readonly subprojeto: DescricaoSubprojeto;
  readonly sugestao: TarefaSugerida;
}

export interface DoHoje {
  readonly cards: readonly CardDeSubprojeto[];
  readonly sugestoes: readonly SugestaoDeSubprojeto[];
  /** Subprojetos ligados que falharam ao responder; o resto da tela segue normal. */
  readonly falhas: readonly DescricaoSubprojeto[];
}

export interface EstadoDoSubprojeto {
  readonly descricao: DescricaoSubprojeto;
  readonly ligado: boolean;
  /** Só dos ligados. */
  readonly saude: Saude | null;
}

export interface Subprojetos {
  /** Os que este app traz, ligados ou não. */
  readonly disponiveis: readonly DescricaoSubprojeto[];
  config(): Promise<ConfigSubprojetos>;
  /** Desligar não apaga nada: os dados continuam no banco dele, mas saem do backup e da tela Hoje. */
  ligar(id: IdSubprojeto, ligado: boolean): Promise<void>;
  estados(): Promise<EstadoDoSubprojeto[]>;
  doHoje(hoje: string): Promise<DoHoje>;
  /** O banco de um subprojeto ligado, para a aba dele. Desligado, recusa. */
  banco(id: IdSubprojeto): Promise<Banco>;
  /** A pessoa confirmou: a sugestão vira tarefa e não aparece mais. */
  aceitar(s: SugestaoDeSubprojeto): Promise<void>;
  /** A sugestão some sem virar tarefa. */
  dispensar(s: SugestaoDeSubprojeto): Promise<void>;
  /** Os bancos dos ligados, para o backup. */
  paraExportar(): Promise<Map<string, BancoDeSubprojeto>>;
  /** Os bancos dos blocos de um backup (ligados ou não); os que este app não tem ficam de fora. */
  paraRestaurar(ids: readonly string[]): Promise<Map<string, BancoDeSubprojeto>>;
}

export interface Configuracoes {
  ler(chave: string): Promise<unknown>;
  gravar(chave: string, valor: unknown): Promise<void>;
}

export function criarSubprojetos({
  modulos = MODULOS,
  configuracoes,
  abrirBanco,
  confirmar,
}: {
  modulos?: readonly ModuloSubprojeto[];
  configuracoes: Configuracoes;
  /** Abre (e migra) o banco do subprojeto. */
  abrirBanco: (id: IdSubprojeto, migracoes: readonly string[]) => Promise<Banco>;
  /** Cria a tarefa confirmada (Dados.confirmar). */
  confirmar: (proposta: Proposta, origem: string) => Promise<void>;
}): Subprojetos {
  const porId = new Map<IdSubprojeto, ModuloSubprojeto>();
  for (const m of modulos) {
    const problemas = problemasDoModulo(m);
    if (problemas.length > 0) throw new Error(`Subprojeto ${m.descricao.id} inválido: ${problemas.join('; ')}.`);
    if (porId.has(m.descricao.id)) throw new Error(`Subprojeto repetido: ${m.descricao.id}.`);
    porId.set(m.descricao.id, m);
  }

  const bancos = new Map<IdSubprojeto, Promise<Banco>>();
  const instancias = new Map<IdSubprojeto, Promise<Subprojeto>>();

  function banco(m: ModuloSubprojeto): Promise<Banco> {
    const id = m.descricao.id;
    let b = bancos.get(id);
    if (!b) {
      b = abrirBanco(id, m.migracoes);
      // Falhou ao abrir: tenta de novo na próxima vez.
      b.catch(() => bancos.delete(id));
      bancos.set(id, b);
    }
    return b;
  }

  function instancia(m: ModuloSubprojeto): Promise<Subprojeto> {
    const id = m.descricao.id;
    let i = instancias.get(id);
    if (!i) {
      i = banco(m).then((b) => {
        const s = m.criar(b);
        const problemas = problemasDoModulo(m, s.tarefasEmSegundoPlano);
        if (problemas.length > 0) throw new Error(`Subprojeto ${id} inválido: ${problemas.join('; ')}.`);
        return s;
      });
      i.catch(() => instancias.delete(id));
      instancias.set(id, i);
    }
    return i;
  }

  // Mudanças na configuração uma de cada vez: dois toques em "Criar tarefa" não criam duas.
  let fila: Promise<unknown> = Promise.resolve();
  function naFila<T>(f: () => Promise<T>): Promise<T> {
    const r = fila.then(f, f);
    fila = r.catch(() => undefined);
    return r;
  }

  const config = async () => lerConfigSubprojetos(await configuracoes.ler(CHAVE_SUBPROJETOS));
  const gravar = (c: ConfigSubprojetos) => configuracoes.gravar(CHAVE_SUBPROJETOS, c);

  /** Os módulos ligados, na ordem em que o app os traz. */
  async function ligados(): Promise<ModuloSubprojeto[]> {
    const c = await config();
    return modulos.filter((m) => c.ligados.includes(m.descricao.id));
  }

  async function bancosDe(ms: readonly ModuloSubprojeto[]): Promise<Map<string, BancoDeSubprojeto>> {
    const mapa = new Map<string, BancoDeSubprojeto>();
    for (const m of ms) {
      mapa.set(m.descricao.id, {
        banco: await banco(m),
        tabelas: m.tabelasBackup,
        ...(m.conversoes ? { conversoes: m.conversoes } : {}),
      });
    }
    return mapa;
  }

  return {
    disponiveis: modulos.map((m) => m.descricao),
    config,
    ligar: (id, ligado) =>
      naFila(async () => {
        if (!porId.has(id)) throw new Error(`Subprojeto desconhecido: ${id}.`);
        await gravar(ligarSubprojeto(await config(), id, ligado));
      }),
    async estados() {
      const c = await config();
      return Promise.all(
        modulos.map(async (m): Promise<EstadoDoSubprojeto> => {
          const ligado = c.ligados.includes(m.descricao.id);
          if (!ligado) return { descricao: m.descricao, ligado, saude: null };
          try {
            return { descricao: m.descricao, ligado, saude: await (await instancia(m)).saude() };
          } catch {
            return { descricao: m.descricao, ligado, saude: { estado: 'erro', mensagem: 'Não foi possível abrir os dados dele.' } };
          }
        }),
      );
    },
    async doHoje(hoje) {
      const c = await config();
      const cards: CardDeSubprojeto[] = [];
      const sugestoes: SugestaoDeSubprojeto[] = [];
      const falhas: DescricaoSubprojeto[] = [];
      for (const m of modulos.filter((x) => c.ligados.includes(x.descricao.id))) {
        const subprojeto = m.descricao;
        try {
          const s = await instancia(m);
          const [seus, sugeridas] = await Promise.all([s.cards(hoje), s.tarefasSugeridas(hoje)]);
          for (const card of seus.slice(0, MAX_CARDS_POR_SUBPROJETO)) cards.push({ subprojeto, card });
          for (const sugestao of sugestoesPendentes(subprojeto.id, sugeridas, c)) {
            sugestoes.push({ id: idDaSugestao(subprojeto.id, sugestao), subprojeto, sugestao });
          }
        } catch (e) {
          console.error(`Subprojeto ${subprojeto.id} falhou`, e);
          falhas.push(subprojeto);
        }
      }
      return { cards, sugestoes, falhas };
    },
    aceitar: ({ id, subprojeto, sugestao }) =>
      naFila(async () => {
        const c = await config();
        // Já aceita ou dispensada (dois toques, ou outra tela): não cria de novo.
        if (c.vistas.includes(id)) return;
        await confirmar(
          { tipo: 'tarefa', titulo: sugestao.titulo, data: sugestao.prazo, hora: null, esforco: sugestao.esforco, recorrencia: null },
          subprojeto.id,
        );
        await gravar(marcarVista(c, id));
      }),
    dispensar: ({ id }) => naFila(async () => gravar(marcarVista(await config(), id))),
    async banco(id) {
      const m = porId.get(id);
      if (!m) throw new Error(`Subprojeto desconhecido: ${id}.`);
      if (!(await config()).ligados.includes(id)) throw new Error(`${m.descricao.nome} está desligado.`);
      return banco(m);
    },
    paraExportar: async () => bancosDe(await ligados()),
    paraRestaurar: (ids) => bancosDe(modulos.filter((m) => ids.includes(m.descricao.id))),
  };
}
