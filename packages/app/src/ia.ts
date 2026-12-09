/**
 * Captura com IA (#41) do lado web. A chave e a chamada ficam no IaPlugin.java; aqui só se
 * monta o pedido, lê a resposta e decide quando usar a IA. No navegador, não há IA.
 */

import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  type ConfigIa,
  lerRespostaIa,
  mensagemFalhaIa,
  type Proposta,
  pedidoIa,
  propostaSimples,
  type ResultadoIa,
  VERSAO_API_IA,
  validarProposta,
} from '@my-board/core';

interface IaPlugin {
  temChave(): Promise<{ tem: boolean }>;
  salvarChave(opcoes: { chave: string }): Promise<void>;
  apagarChave(): Promise<void>;
  capturar(opcoes: { versao: string; corpo: string }): Promise<{ status: number; corpo: string }>;
}

/** A IA do aparelho; `disponivel` é falso no navegador. */
export interface Ia {
  readonly disponivel: boolean;
  temChave(): Promise<boolean>;
  salvarChave(chave: string): Promise<void>;
  apagarChave(): Promise<void>;
  /** Pede a proposta à API; nunca lança: falhas voltam como motivo. */
  interpretar(texto: string, hoje: string): Promise<ResultadoIa>;
}

export const semIa: Ia = {
  disponivel: false,
  temChave: async () => false,
  salvarChave: async () => {
    throw new Error('A IA só funciona no app do celular.');
  },
  apagarChave: async () => {},
  interpretar: async () => ({ ok: false, motivo: 'rede' }),
};

export function iaDoAparelho(): Ia {
  if (!Capacitor.isNativePlatform()) return semIa;
  const plugin = registerPlugin<IaPlugin>('Ia');
  return {
    disponivel: true,
    temChave: async () => (await plugin.temChave()).tem,
    salvarChave: (chave) => plugin.salvarChave({ chave }),
    apagarChave: () => plugin.apagarChave(),
    async interpretar(texto, hoje) {
      try {
        const { status, corpo } = await plugin.capturar({ versao: VERSAO_API_IA, corpo: JSON.stringify(pedidoIa(texto, hoje)) });
        return lerRespostaIa(status, corpo);
      } catch (e) {
        // A chave sumiu (ex.: o cofre foi apagado) ou o pedido foi recusado antes de sair.
        return { ok: false, motivo: (e as { code?: string }).code === 'SEM_CHAVE' ? 'chave' : 'resposta' };
      }
    },
  };
}

/** O que a captura precisa saber da configuração e do contador de pedidos. */
export interface UsoDaIa {
  configIa(): Promise<ConfigIa>;
  pedidosIaHoje(): Promise<number>;
  /** Conta um pedido de hoje (antes de sair, para o limite valer mesmo se a resposta não vier). */
  registrarPedidoIa(): Promise<void>;
}

export interface Interpretacao {
  readonly proposta: Proposta;
  /** A proposta veio da IA. */
  readonly daIa: boolean;
  /** Por que não usou a IA, quando ela estava ligada. */
  readonly aviso: string | null;
}

const REGRAS_LOCAIS = 'Usei as regras do aparelho.';

/**
 * A proposta para o texto: pela IA, se estiver ligada, com chave e dentro do limite do dia;
 * senão (ou se a IA falhar), pelas regras locais, com o aviso do motivo.
 * `null` se o texto não vira proposta nenhuma.
 */
export async function interpretarCaptura(texto: string, hoje: string, ia: Ia, uso: UsoDaIa): Promise<Interpretacao | null> {
  const local = validarProposta(propostaSimples(texto, hoje));
  const semIa = (aviso: string | null): Interpretacao | null => (local.ok ? { proposta: local.proposta, daIa: false, aviso } : null);

  if (!ia.disponivel) return semIa(null);
  const config = await uso.configIa();
  if (!config.ligada) return semIa(null);
  if (!(await ia.temChave())) return semIa(`A IA está ligada, mas falta a chave (veja em IA). ${REGRAS_LOCAIS}`);
  if ((await uso.pedidosIaHoje()) >= config.limiteDiario) {
    return semIa(`A IA chegou ao limite de ${config.limiteDiario} pedidos de hoje. ${REGRAS_LOCAIS}`);
  }
  await uso.registrarPedidoIa();
  const r = await ia.interpretar(texto, hoje);
  if (r.ok) return { proposta: r.proposta, daIa: true, aviso: null };
  return semIa(`${mensagemFalhaIa(r.motivo)} ${REGRAS_LOCAIS}`);
}
