import { diaNoFuso, type Proposta, propostaSimples } from '@my-board/core';
import { FalhaIa, type Interpretador, type MotivoFalhaIa } from './interpretador.ts';
import type { RepositorioCapturas, ViaCaptura } from './repositorio.ts';

/** Mensagens maiores que isto não são capturas: são textos para guardar em outro lugar. */
export const MAX_TEXTO_CAPTURA = 1000;

export const LIMITE_DIARIO_PADRAO = 50;

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'] as const;

/** Por que a proposta veio do modo simples em vez da IA. */
export type MotivoSimples = 'sem-ia' | 'limite-diario' | MotivoFalhaIa;

export interface CapturaPendente {
  readonly id: string;
  readonly proposta: Proposta;
  readonly via: ViaCaptura;
  /** Presente quando havia IA configurada e ela não foi usada. */
  readonly motivo?: MotivoSimples;
}

export interface ServicoCaptura {
  propor(chatId: number, texto: string): Promise<CapturaPendente>;
}

export const AVISOS: Record<Exclude<MotivoSimples, 'sem-ia'>, string> = {
  'limite-diario': 'Limite diário da IA atingido; montei a proposta simples.',
  chave: 'A chave da Anthropic foi recusada (confira ANTHROPIC_API_KEY); montei a proposta simples.',
  limite: 'A API da Anthropic pediu uma pausa (limite de uso); montei a proposta simples.',
  indisponivel: 'A IA não respondeu; montei a proposta simples.',
  recusa: 'A IA não quis interpretar essa mensagem; montei a proposta simples.',
  formato: 'A IA devolveu algo que não entendi; montei a proposta simples.',
};

export function criarServicoCaptura(opcoes: {
  capturas: RepositorioCapturas;
  /** `null`: sem ANTHROPIC_API_KEY, tudo vira proposta simples. */
  interpretador: Interpretador | null;
  fuso: string;
  limiteDiario?: number;
  agora?: () => Date;
  log?: (mensagem: string) => void;
}): ServicoCaptura {
  const agora = opcoes.agora ?? (() => new Date());
  const log = opcoes.log ?? console.log;
  const limite = opcoes.limiteDiario ?? LIMITE_DIARIO_PADRAO;

  async function montar(texto: string, momento: Date): Promise<Omit<CapturaPendente, 'id'>> {
    const hoje = diaNoFuso(momento, opcoes.fuso);
    const simples = (motivo?: MotivoSimples) => ({
      proposta: propostaSimples(texto, hoje),
      via: 'simples' as const,
      ...(motivo ? { motivo } : {}),
    });
    if (!opcoes.interpretador) return simples();

    // Janela móvel de 24 h: protege a conta de um laço ou de um chat comprometido.
    const usadas = await opcoes.capturas.contarViaIaDesde(new Date(momento.getTime() - 24 * 60 * 60_000));
    if (usadas >= limite) return simples('limite-diario');

    try {
      const diaDaSemana = DIAS[new Date(`${hoje}T12:00:00Z`).getUTCDay()] ?? '';
      const proposta = await opcoes.interpretador.interpretar(texto, { hoje, diaDaSemana, fuso: opcoes.fuso });
      return { proposta, via: 'ia' };
    } catch (erro) {
      if (!(erro instanceof FalhaIa)) throw erro;
      // Só o motivo e o detalhe técnico (status HTTP, categoria); nunca o texto da mensagem.
      log(`Captura sem IA (${erro.motivo}: ${erro.message}).`);
      return simples(erro.motivo);
    }
  }

  return {
    async propor(chatId, texto) {
      const momento = agora();
      const montada = await montar(texto, momento);
      const { id } = await opcoes.capturas.criarPendente({ chatId, texto, proposta: montada.proposta, via: montada.via });
      return { id, ...montada };
    },
  };
}
