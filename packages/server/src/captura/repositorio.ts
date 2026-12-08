import type { Proposta } from '@my-board/core';
import { and, count, desc, eq, gte } from 'drizzle-orm';
import type { Banco } from '../db/cliente.ts';
import { capturas, ideias, tarefas } from '../db/schema.ts';
import { idValido } from '../tarefas/repositorio.ts';

/** Uma proposta sem resposta por mais que isto expira. */
export const VALIDADE_CAPTURA_MS = 60 * 60_000;

export type ViaCaptura = 'ia' | 'simples';

export type Confirmacao =
  | { readonly status: 'criada'; readonly destino: 'tarefa' | 'ideia'; readonly proposta: Proposta }
  | { readonly status: 'expirada' }
  /** Não existe, é de outro chat ou já foi respondida. */
  | { readonly status: 'indisponivel' };

export interface RepositorioCapturas {
  criarPendente(dados: { chatId: number; texto: string; proposta: Proposta; via: ViaCaptura }): Promise<{ id: string }>;
  /** Quantas propostas a IA montou desde o instante dado (para o limite diário). */
  contarViaIaDesde(desde: Date): Promise<number>;
  confirmar(id: string, chatId: number, agora: Date): Promise<Confirmacao>;
  /** Descarta uma pendente e devolve o texto original; `null` se não houver o que descartar. */
  descartar(id: string, chatId: number, agora: Date): Promise<{ texto: string } | null>;
  /** As ideias mais recentes primeiro. */
  ultimasIdeias(limite: number): Promise<{ texto: string; criadaEm: Date }[]>;
}

/** Notas da tarefa: a hora (e, para eventos, o aviso de que a Agenda chega com a #11). */
function notas(p: Proposta): string | null {
  if (p.tipo === 'evento') return p.hora ? `Evento às ${p.hora}` : 'Evento';
  return p.hora ? `Às ${p.hora}` : null;
}

export function criarRepositorioCapturas({ db }: Pick<Banco, 'db'>): RepositorioCapturas {
  return {
    async criarPendente({ chatId, texto, proposta, via }) {
      const [linha] = await db.insert(capturas).values({ chatId, texto, proposta, via }).returning({ id: capturas.id });
      if (!linha) throw new Error('O banco não devolveu a captura criada.');
      return linha;
    },

    async contarViaIaDesde(desde) {
      const [r] = await db
        .select({ total: count() })
        .from(capturas)
        .where(and(eq(capturas.via, 'ia'), gte(capturas.criadaEm, desde)));
      return r?.total ?? 0;
    },

    async confirmar(id, chatId, agora) {
      if (!idValido(id)) return { status: 'indisponivel' };
      return db.transaction(async (tx) => {
        // FOR UPDATE: dois cliques no "Sim" ao mesmo tempo não criam duas tarefas.
        const [captura] = await tx
          .select()
          .from(capturas)
          .where(and(eq(capturas.id, id), eq(capturas.chatId, chatId)))
          .for('update');
        if (captura?.estado !== 'pendente') return { status: 'indisponivel' } as const;

        if (agora.getTime() - captura.criadaEm.getTime() > VALIDADE_CAPTURA_MS) {
          await tx.update(capturas).set({ estado: 'expirada', resolvidaEm: agora }).where(eq(capturas.id, id));
          return { status: 'expirada' } as const;
        }

        const proposta = captura.proposta as Proposta;
        await tx.update(capturas).set({ estado: 'confirmada', resolvidaEm: agora }).where(eq(capturas.id, id));
        if (proposta.tipo === 'ideia') {
          await tx.insert(ideias).values({ texto: proposta.titulo, origem: 'captura' });
          return { status: 'criada', destino: 'ideia', proposta } as const;
        }
        await tx.insert(tarefas).values({
          titulo: proposta.titulo,
          prazo: proposta.data,
          esforco: proposta.esforco,
          recorrencia: proposta.recorrencia,
          notas: notas(proposta),
          origem: 'captura',
        });
        return { status: 'criada', destino: 'tarefa', proposta } as const;
      });
    },

    async descartar(id, chatId, agora) {
      if (!idValido(id)) return null;
      const [linha] = await db
        .update(capturas)
        .set({ estado: 'descartada', resolvidaEm: agora })
        .where(and(eq(capturas.id, id), eq(capturas.chatId, chatId), eq(capturas.estado, 'pendente')))
        .returning({ texto: capturas.texto });
      return linha ?? null;
    },

    ultimasIdeias(limite) {
      return db.select({ texto: ideias.texto, criadaEm: ideias.criadaEm }).from(ideias).orderBy(desc(ideias.criadaEm)).limit(limite);
    },
  };
}
