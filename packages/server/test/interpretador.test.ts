import { describe, expect, it } from 'vitest';
import { criarInterpretadorClaude, FalhaIa, INSTRUCOES } from '../src/captura/interpretador.ts';

/** O SDK de verdade, com a rede trocada por respostas prontas: nenhuma chamada paga. */

const CONTEXTO = { hoje: '2026-12-08', diaDaSemana: 'terça-feira', fuso: 'America/Sao_Paulo' };

const SAIDA_OK = {
  tipo: 'tarefa',
  titulo: 'Pagar IPVA',
  data: '2026-12-11',
  hora: null,
  esforco: 'P',
  recorrencia: { tipo: 'nenhuma', dias_semana: [], dia_do_mes: null },
};

function mensagemApi(conteudo: unknown, stopReason = 'end_turn', extra: Record<string, unknown> = {}) {
  return {
    id: 'msg_teste',
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-5-5',
    content: conteudo === null ? [] : [{ type: 'text', text: typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo) }],
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
    ...extra,
  };
}

function falsoFetch(status: number, corpo: unknown) {
  const pedidos: Record<string, unknown>[] = [];
  const fetch: typeof globalThis.fetch = async (_url, init) => {
    pedidos.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(corpo), {
      status,
      // retry-after-ms 0: a nova tentativa do SDK em 429/5xx não atrasa o teste.
      headers: { 'content-type': 'application/json', 'retry-after-ms': '0' },
    });
  };
  return { fetch, pedidos };
}

function erroApi(tipo: string) {
  return { type: 'error', error: { type: tipo, message: 'x' } };
}

async function motivoDaFalha(promessa: Promise<unknown>) {
  const erro = await promessa.catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(FalhaIa);
  return (erro as FalhaIa).motivo;
}

describe('interpretador Claude', () => {
  it('monta a proposta a partir da saída estruturada', async () => {
    const { fetch, pedidos } = falsoFetch(200, mensagemApi(SAIDA_OK));
    const ia = criarInterpretadorClaude({ apiKey: 'sk-teste', fetch });
    await expect(ia.interpretar('pagar IPVA sexta', CONTEXTO)).resolves.toEqual({
      tipo: 'tarefa',
      titulo: 'Pagar IPVA',
      data: '2026-12-11',
      hora: null,
      esforco: 'P',
      recorrencia: null,
    });

    const pedido = pedidos[0] as {
      model: string;
      system: string;
      output_config: { effort: string; format: { type: string } };
      messages: { content: string }[];
    };
    expect(pedido.model).toBe('claude-haiku-5-5');
    expect(pedido.system).toBe(INSTRUCOES);
    expect(pedido.output_config.effort).toBe('low');
    expect(pedido.output_config.format.type).toBe('json_schema');
    expect(pedido.messages[0]?.content).toContain('Hoje é terça-feira, 2026-12-08');
    expect(pedido.messages[0]?.content).toContain('<mensagem>\npagar IPVA sexta\n</mensagem>');
  });

  it('converte a recorrência para o formato do core', async () => {
    const saida = {
      ...SAIDA_OK,
      titulo: 'Estudar Spring AI',
      data: '2026-12-14',
      esforco: 'G',
      recorrencia: { tipo: 'semanal', dias_semana: ['seg'], dia_do_mes: null },
    };
    const ia = criarInterpretadorClaude({ apiKey: 'sk-teste', fetch: falsoFetch(200, mensagemApi(saida)).fetch });
    await expect(ia.interpretar('estudar spring ai toda segunda', CONTEXTO)).resolves.toMatchObject({
      recorrencia: { tipo: 'semanal', dias: ['seg'] },
    });
  });

  it('usa o modelo configurado', async () => {
    const { fetch, pedidos } = falsoFetch(200, mensagemApi(SAIDA_OK));
    await criarInterpretadorClaude({ apiKey: 'sk-teste', modelo: 'claude-sonnet-5-5', fetch }).interpretar('x', CONTEXTO);
    expect(pedidos[0]?.model).toBe('claude-sonnet-5-5');
  });

  it('chave recusada (401) vira motivo "chave"', async () => {
    const ia = criarInterpretadorClaude({ apiKey: 'sk-ruim', fetch: falsoFetch(401, erroApi('authentication_error')).fetch });
    expect(await motivoDaFalha(ia.interpretar('x', CONTEXTO))).toBe('chave');
  });

  it('limite de uso (429) vira motivo "limite"', async () => {
    const ia = criarInterpretadorClaude({ apiKey: 'sk-teste', fetch: falsoFetch(429, erroApi('rate_limit_error')).fetch });
    expect(await motivoDaFalha(ia.interpretar('x', CONTEXTO))).toBe('limite');
  });

  it('erro do servidor vira motivo "indisponivel"', async () => {
    const ia = criarInterpretadorClaude({ apiKey: 'sk-teste', fetch: falsoFetch(529, erroApi('overloaded_error')).fetch });
    expect(await motivoDaFalha(ia.interpretar('x', CONTEXTO))).toBe('indisponivel');
  });

  it('recusa vira motivo "recusa"', async () => {
    const ia = criarInterpretadorClaude({ apiKey: 'sk-teste', fetch: falsoFetch(200, mensagemApi(null, 'refusal')).fetch });
    expect(await motivoDaFalha(ia.interpretar('x', CONTEXTO))).toBe('recusa');
  });

  it('data impossível vira motivo "formato"', async () => {
    const saida = { ...SAIDA_OK, data: '2026-02-30' };
    const ia = criarInterpretadorClaude({ apiKey: 'sk-teste', fetch: falsoFetch(200, mensagemApi(saida)).fetch });
    expect(await motivoDaFalha(ia.interpretar('x', CONTEXTO))).toBe('formato');
  });

  it('saída que não é JSON vira motivo "formato"', async () => {
    const ia = criarInterpretadorClaude({ apiKey: 'sk-teste', fetch: falsoFetch(200, mensagemApi('não sei')).fetch });
    expect(await motivoDaFalha(ia.interpretar('x', CONTEXTO))).toBe('formato');
  });

  it('saída fora do schema vira motivo "formato"', async () => {
    const saida = { ...SAIDA_OK, tipo: 'lembrete' };
    const ia = criarInterpretadorClaude({ apiKey: 'sk-teste', fetch: falsoFetch(200, mensagemApi(saida)).fetch });
    expect(await motivoDaFalha(ia.interpretar('x', CONTEXTO))).toBe('formato');
  });
});
