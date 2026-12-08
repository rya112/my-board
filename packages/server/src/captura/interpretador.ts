import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { DIAS_SEMANA, type Proposta, type Recorrencia, validarProposta } from '@my-board/core';
import { z } from 'zod';

/** Transforma uma mensagem livre numa proposta. */
export interface Interpretador {
  interpretar(texto: string, contexto: { hoje: string; diaDaSemana: string; fuso: string }): Promise<Proposta>;
}

/** Por que a IA não respondeu; o bot cai para a proposta simples e avisa. */
export type MotivoFalhaIa = 'chave' | 'limite' | 'indisponivel' | 'recusa' | 'formato';

export class FalhaIa extends Error {
  readonly motivo: MotivoFalhaIa;
  constructor(motivo: MotivoFalhaIa, detalhe: string) {
    super(detalhe);
    this.name = 'FalhaIa';
    this.motivo = motivo;
  }
}

export const MODELO_PADRAO = 'claude-haiku-5-5';

/**
 * Schema da saída estruturada. Achatado (sem uniões) de propósito: é o formato mais
 * previsível para a IA preencher; a conversão para o tipo do core vem depois.
 */
const SaidaIa = z.object({
  tipo: z.enum(['tarefa', 'evento', 'ideia']),
  titulo: z.string(),
  data: z.string().nullable().describe('AAAA-MM-DD ou null'),
  hora: z.string().nullable().describe('HH:MM em 24 h ou null'),
  esforco: z.enum(['P', 'M', 'G']),
  recorrencia: z.object({
    tipo: z.enum(['nenhuma', 'diaria', 'dias_uteis', 'semanal', 'mensal']),
    dias_semana: z.array(z.enum(DIAS_SEMANA)).describe('só para semanal; senão lista vazia'),
    dia_do_mes: z.number().int().nullable().describe('só para mensal; senão null'),
  }),
});
type SaidaIa = z.infer<typeof SaidaIa>;

export const INSTRUCOES = `Você organiza as tarefas de uma pessoa. Ela manda mensagens curtas em português, do celular, e você transforma cada uma numa proposta estruturada, que ela vai confirmar antes de qualquer coisa ser gravada.

Tipo:
- "evento": compromisso num dia e, em geral, num horário (consulta, reunião, aula, aniversário).
- "ideia": algo para registrar ou pensar, sem ação definida ("ideia:", "e se...", tema para um vídeo).
- "tarefa": todo o resto, inclusive o que tem prazo ("pagar IPVA sexta").

Título: curto e direto, sem a data, a hora nem palavras como "lembrar de". Para tarefas, comece pelo verbo ("Pagar IPVA"). Mantenha nomes próprios e termos técnicos como foram escritos.

Data (AAAA-MM-DD), a partir da data de hoje informada:
- "hoje", "amanhã", "depois de amanhã": conte a partir de hoje.
- Dia da semana sem complemento ("sexta"): a próxima ocorrência, contando hoje.
- "semana que vem" sem dia: a segunda-feira da próxima semana.
- "dia 15": o próximo dia 15 (este mês, se ainda não passou).
- "até sábado": a data do sábado.
- Sem indicação de data: null. Ideias: sempre null.

Hora: HH:MM em 24 h ("14h" = "14:00", "7 da noite" = "19:00"); null se não houver.

Esforço: P para coisas de até uns 15 minutos (ligar, pagar, mandar mensagem), M para até cerca de uma hora, G para o que leva mais que isso (estudar um tema, gravar e editar um vídeo).

Recorrência: "todo dia" = diaria; "dias úteis" ou "de segunda a sexta" = dias_uteis; "toda segunda" = semanal com ["seg"]; "todo dia 5" = mensal com 5. Para recorrentes, a data é a primeira ocorrência a partir de hoje. Sem repetição: tipo "nenhuma".

Use só o que está na mensagem: não invente datas, horários nem detalhes.`;

function paraRecorrencia(r: SaidaIa['recorrencia']): Recorrencia | null {
  switch (r.tipo) {
    case 'nenhuma':
      return null;
    case 'diaria':
    case 'dias_uteis':
      return { tipo: r.tipo };
    case 'semanal':
      return { tipo: 'semanal', dias: r.dias_semana };
    case 'mensal':
      return { tipo: 'mensal', dia: r.dia_do_mes ?? 0 };
  }
}

export function paraProposta(saida: SaidaIa): Proposta {
  const resultado = validarProposta({
    tipo: saida.tipo,
    titulo: saida.titulo,
    data: saida.data,
    hora: saida.hora,
    esforco: saida.esforco,
    recorrencia: paraRecorrencia(saida.recorrencia),
  });
  if (!resultado.ok) throw new FalhaIa('formato', resultado.motivo);
  return resultado.proposta;
}

function traduzirErro(erro: unknown): FalhaIa {
  if (erro instanceof FalhaIa) return erro;
  if (erro instanceof Anthropic.AuthenticationError || erro instanceof Anthropic.PermissionDeniedError) {
    return new FalhaIa('chave', `${erro.status}`);
  }
  if (erro instanceof Anthropic.RateLimitError) return new FalhaIa('limite', '429');
  // APIError cobre também falhas de conexão e de prazo (APIConnectionError e derivados).
  if (erro instanceof Anthropic.APIError) return new FalhaIa('indisponivel', `${erro.status ?? 'sem conexão'}`);
  // Os outros erros do SDK aqui vêm do parse: saída que não é JSON ou não passa no schema.
  if (erro instanceof Anthropic.AnthropicError) return new FalhaIa('formato', 'saída fora do schema');
  return new FalhaIa('indisponivel', erro instanceof Error ? erro.name : 'desconhecido');
}

export function criarInterpretadorClaude(opcoes: {
  apiKey: string;
  modelo?: string;
  /** Para testes: substitui a rede. */
  fetch?: typeof globalThis.fetch;
}): Interpretador {
  // Poucas tentativas e prazo curto: quem espera é uma pessoa no celular.
  const cliente = new Anthropic({
    apiKey: opcoes.apiKey,
    maxRetries: 1,
    timeout: 30_000,
    ...(opcoes.fetch ? { fetch: opcoes.fetch } : {}),
  });
  const modelo = opcoes.modelo ?? MODELO_PADRAO;

  return {
    async interpretar(texto, { hoje, diaDaSemana, fuso }) {
      const resposta = await cliente.messages
        .parse({
          model: modelo,
          max_tokens: 2048,
          system: INSTRUCOES,
          messages: [
            {
              role: 'user',
              content: `Hoje é ${diaDaSemana}, ${hoje} (fuso ${fuso}).\n\n<mensagem>\n${texto}\n</mensagem>`,
            },
          ],
          // Extração curta: esforço baixo basta e sai mais barato e rápido.
          output_config: { effort: 'low', format: zodOutputFormat(SaidaIa) },
        })
        .catch((erro: unknown) => {
          throw traduzirErro(erro);
        });

      if (resposta.stop_reason === 'refusal') throw new FalhaIa('recusa', resposta.stop_details?.category ?? 'sem categoria');
      if (!resposta.parsed_output) throw new FalhaIa('formato', `sem saída estruturada (stop_reason ${resposta.stop_reason})`);
      return paraProposta(resposta.parsed_output);
    },
  };
}
