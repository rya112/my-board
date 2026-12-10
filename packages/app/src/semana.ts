/**
 * Semana cumprida (#15) do lado do app: fecha as semanas que terminaram (gravando o resultado)
 * e diz como está a semana atual e a sequência. As regras ficam no `core`.
 */
import {
  type AvaliacaoSemana,
  type AvisoPlanejado,
  avaliarSemana,
  type ConfigSemana,
  fecharSemana,
  horaNoFuso,
  inicioDaSemana,
  planejarAvisoDaSemana,
  type SemanaFechada,
  semanasParaFechar,
  sequencia,
  somarDias,
  suspensaoDaRotina,
} from '@my-board/core';
import { type Agenda, lerAgenda } from './agenda.ts';
import type { Dados } from './dados.ts';

/**
 * Os dias de férias entre `de` e `ate`: as dos avisos (#38) e os eventos "Férias" da agenda
 * (#11). `null` quando a agenda está ligada mas a leitura falhou: aí não dá para fechar semana.
 */
export type FeriasEntre = (de: string, ate: string) => Promise<((dia: string) => boolean) | null>;

const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

export function feriasDoAparelho(dados: Dados, agenda: Agenda, fuso: () => string): FeriasEntre {
  return async (de, ate) => {
    const [avisos, configAgenda] = await Promise.all([dados.avisos(), dados.configAgenda()]);
    const leitura = await lerAgenda(agenda, configAgenda, de, diasEntre(de, ate));
    if (leitura.estado === 'falhou') return null;
    return suspensaoDaRotina(avisos.ferias, leitura.estado === 'ok' ? leitura.eventos : [], fuso());
  };
}

export interface SituacaoSemana {
  readonly config: ConfigSemana;
  readonly atual: AvaliacaoSemana;
  /** Da mais antiga para a mais nova. */
  readonly fechadas: readonly SemanaFechada[];
  /** A sequência sem a semana atual: o que fica se ela não cumprir. */
  readonly sequenciaAntes: number;
  /** Com a semana atual, se ela já foi cumprida. */
  readonly sequencia: number;
}

/**
 * Fecha as semanas que terminaram desde a última vez (com as férias de então) e avalia a atual.
 * Se a agenda não pôde ser lida, deixa para fechar depois, para uma semana de férias não
 * fechar como não cumprida.
 */
export async function situacaoDaSemana(dados: Dados, ferias: FeriasEntre, hoje: string): Promise<SituacaoSemana> {
  const config = await dados.configSemana();
  let fechadas = await dados.semanasFechadas();
  const pendentes = semanasParaFechar(config, fechadas.at(-1)?.inicio ?? null, hoje);
  const inicioAtual = inicioDaSemana(hoje);
  const de = pendentes[0] ?? inicioAtual;
  const ate = somarDias(inicioAtual, 6);
  const [conclusoes, congelado] = await Promise.all([dados.conclusoesEntre(de, ate), ferias(de, ate)]);
  const avaliar = (inicio: string) => avaliarSemana({ config, inicio, hoje, conclusoes, ferias: congelado ?? (() => false) });
  if (pendentes.length > 0 && congelado) {
    await dados.fecharSemanas(pendentes.map((s) => fecharSemana(avaliar(s))));
    fechadas = await dados.semanasFechadas();
  }
  const atual = avaliar(inicioAtual);
  return { config, atual, fechadas, sequenciaAntes: sequencia(fechadas), sequencia: sequencia(fechadas, atual) };
}

/** O aviso de domingo para o reagendamento; nunca lança (sem ele, os outros avisos saem). */
export function avisoDeDomingo(
  dados: Dados,
  ferias: FeriasEntre,
): (hoje: string, agora: Date, fuso: string) => Promise<AvisoPlanejado | null> {
  return async (hoje, agora, fuso) => {
    try {
      // Desligada: nem lê a agenda.
      if (!(await dados.configSemana()).ligada) return null;
      const s = await situacaoDaSemana(dados, ferias, hoje);
      const [avisos, missoes, { feitas }] = await Promise.all([dados.avisos(), dados.missoes(), dados.missoesDaSemana()]);
      const missoesPendentes = missoes.filter((m) => !feitas.includes(m.id)).map((m) => m.nome);
      return planejarAvisoDaSemana({ ...s, hoje, agora: horaNoFuso(agora, fuso), ferias: avisos.ferias, missoesPendentes });
    } catch (e) {
      console.error('Não foi possível planejar o aviso da semana', e);
      return null;
    }
  };
}
