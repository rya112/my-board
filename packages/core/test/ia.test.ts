import { describe, expect, it } from 'vitest';
import {
  chaveIaValida,
  IA_PADRAO,
  instrucoesIa,
  LIMITE_IA_PADRAO,
  lerConfigIa,
  lerRespostaIa,
  MODELO_IA,
  pedidoIa,
  pedidosHoje,
  schemaProposta,
  somarPedido,
  validarConfigIa,
} from '../src/ia.ts';

const HOJE = '2026-12-09'; // quarta-feira

/** Uma resposta 200 da API com a saída estruturada no bloco de texto. */
function resposta(saida: unknown, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: MODELO_IA,
    content: [{ type: 'text', text: typeof saida === 'string' ? saida : JSON.stringify(saida) }],
    stop_reason: 'end_turn',
    usage: { input_tokens: 400, output_tokens: 40 },
    ...extra,
  });
}

const ipva = { tipo: 'tarefa', titulo: 'Pagar IPVA', data: '2026-12-11', hora: null, esforco: 'P', recorrencia: null };

describe('pedidoIa', () => {
  it('monta o pedido com o modelo, a saída estruturada e a anotação na mensagem da pessoa', () => {
    const p = pedidoIa('pagar IPVA sexta', HOJE);
    expect(p).toMatchObject({
      model: 'claude-haiku-5-5',
      thinking: { type: 'disabled' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema: schemaProposta() } },
      messages: [{ role: 'user', content: 'pagar IPVA sexta' }],
    });
    // Parâmetros que a versão 2026-10-21 da API recusa no Haiku 5.5.
    expect(p).not.toHaveProperty('temperature');
    expect(p).not.toHaveProperty('top_p');
  });

  it('as instruções dizem que dia é hoje', () => {
    expect(instrucoesIa(HOJE)).toContain('Hoje é quarta-feira, 2026-12-09.');
  });
});

describe('schemaProposta()', () => {
  /** A saída estruturada exige additionalProperties: false e todos os campos em required. */
  function conferir(no: unknown): void {
    if (Array.isArray(no)) {
      for (const n of no) conferir(n);
      return;
    }
    if (typeof no !== 'object' || no === null) return;
    const o = no as Record<string, unknown>;
    if (o.type === 'object') {
      expect(o.additionalProperties).toBe(false);
      expect(o.required).toEqual(Object.keys(o.properties as object));
    }
    for (const chave of ['minimum', 'maximum', 'minLength', 'maxLength', 'pattern']) expect(o).not.toHaveProperty(chave);
    for (const v of Object.values(o)) conferir(v);
  }

  it('só usa o que a saída estruturada aceita', () => {
    conferir(schemaProposta());
  });
});

describe('lerRespostaIa', () => {
  it('aceita uma proposta válida', () => {
    expect(lerRespostaIa(200, resposta(ipva))).toEqual({ ok: true, proposta: ipva });
  });

  it('acha o bloco de texto mesmo depois de outros blocos', () => {
    const corpo = JSON.parse(resposta(ipva)) as { content: unknown[] };
    corpo.content.unshift({ type: 'thinking', thinking: '', signature: 'x' });
    expect(lerRespostaIa(200, JSON.stringify(corpo))).toMatchObject({ ok: true });
  });

  it('aceita recorrência e normaliza ideia', () => {
    const semanal = { ...ipva, titulo: 'Academia', recorrencia: { tipo: 'semanal', dias: ['seg', 'qua'] } };
    expect(lerRespostaIa(200, resposta(semanal))).toMatchObject({
      ok: true,
      proposta: { recorrencia: { tipo: 'semanal', dias: ['seg', 'qua'] } },
    });
    const mensal = { ...ipva, titulo: 'Reunião', recorrencia: { tipo: 'mensal_semana', ordem: 1, dia: 'dom' } };
    expect(lerRespostaIa(200, resposta(mensal))).toMatchObject({
      ok: true,
      proposta: { recorrencia: { tipo: 'mensal_semana', ordem: 1 } },
    });
    expect(lerRespostaIa(200, resposta({ ...mensal, recorrencia: { tipo: 'mensal_semana', ordem: 6, dia: 'dom' } }))).toEqual({
      ok: false,
      motivo: 'resposta',
    });
    const ideia = { ...ipva, tipo: 'ideia', titulo: 'Vídeo sobre RAG' };
    expect(lerRespostaIa(200, resposta(ideia))).toMatchObject({ ok: true, proposta: { tipo: 'ideia', data: null } });
  });

  it('recusa o que validarProposta recusa ou tipos errados', () => {
    for (const ruim of [
      { ...ipva, data: '2026-02-30' },
      { ...ipva, hora: '25:00' },
      { ...ipva, titulo: '  ' },
      { ...ipva, esforco: 'XG' },
      { ...ipva, tipo: 'lembrete' },
      { ...ipva, data: 11 },
      { ...ipva, recorrencia: { tipo: 'semanal', dias: 'seg' } },
      { ...ipva, recorrencia: { tipo: 'anual' } },
      { ...ipva, recorrencia: undefined },
      [ipva],
      'não é JSON',
    ]) {
      expect(lerRespostaIa(200, resposta(ruim))).toEqual({ ok: false, motivo: 'resposta' });
    }
  });

  it('recusa, corte por max_tokens e corpo estranho', () => {
    expect(lerRespostaIa(200, resposta(ipva, { stop_reason: 'refusal' }))).toEqual({ ok: false, motivo: 'recusa' });
    expect(lerRespostaIa(200, resposta(ipva, { stop_reason: 'max_tokens' }))).toEqual({ ok: false, motivo: 'resposta' });
    expect(lerRespostaIa(200, resposta(ipva, { content: [] }))).toEqual({ ok: false, motivo: 'resposta' });
    expect(lerRespostaIa(200, '<html>')).toEqual({ ok: false, motivo: 'resposta' });
    expect(lerRespostaIa(200, '')).toEqual({ ok: false, motivo: 'resposta' });
  });

  it('erros HTTP viram o motivo certo', () => {
    const erro = (tipo: string, detalhes?: object) =>
      JSON.stringify({ type: 'error', error: { type: tipo, message: 'x', ...(detalhes ? { details: detalhes } : {}) } });
    expect(lerRespostaIa(0, '')).toEqual({ ok: false, motivo: 'rede' });
    expect(lerRespostaIa(401, erro('authentication_error'))).toEqual({ ok: false, motivo: 'chave' });
    expect(lerRespostaIa(403, erro('permission_error'))).toEqual({ ok: false, motivo: 'chave' });
    expect(lerRespostaIa(402, erro('billing_error'))).toEqual({ ok: false, motivo: 'credito' });
    expect(lerRespostaIa(429, erro('rate_limit_error'))).toEqual({ ok: false, motivo: 'limite' });
    expect(lerRespostaIa(429, erro('rate_limit_error', { error_code: 'enforced_spend_limit_reached' }))).toEqual({
      ok: false,
      motivo: 'gasto',
    });
    expect(lerRespostaIa(529, erro('overloaded_error'))).toEqual({ ok: false, motivo: 'indisponivel' });
    expect(lerRespostaIa(500, 'falhou')).toEqual({ ok: false, motivo: 'indisponivel' });
    expect(lerRespostaIa(400, erro('invalid_request_error'))).toEqual({ ok: false, motivo: 'resposta' });
  });
});

describe('configuração e limite diário', () => {
  it('começa desligada; lê o gravado e cai no padrão se estragado', () => {
    expect(lerConfigIa(undefined)).toEqual(IA_PADRAO);
    expect(IA_PADRAO.ligada).toBe(false);
    expect(lerConfigIa({ ligada: true, limiteDiario: 10 })).toEqual({ ligada: true, limiteDiario: 10 });
    expect(lerConfigIa({ ligada: 'sim', limiteDiario: 0 })).toEqual({ ligada: false, limiteDiario: LIMITE_IA_PADRAO });
  });

  it('valida o limite', () => {
    expect(validarConfigIa({ ligada: true, limiteDiario: 1 })).toBeNull();
    expect(validarConfigIa({ ligada: true, limiteDiario: 0 })).not.toBeNull();
    expect(validarConfigIa({ ligada: true, limiteDiario: 2.5 })).not.toBeNull();
    expect(validarConfigIa({ ligada: true, limiteDiario: 501 })).not.toBeNull();
  });

  it('o contador zera na virada do dia', () => {
    expect(pedidosHoje(undefined, HOJE)).toBe(0);
    expect(pedidosHoje({ dia: HOJE, pedidos: 3 }, HOJE)).toBe(3);
    expect(pedidosHoje({ dia: '2026-12-08', pedidos: 3 }, HOJE)).toBe(0);
    expect(somarPedido({ dia: '2026-12-08', pedidos: 3 }, HOJE)).toEqual({ dia: HOJE, pedidos: 1 });
    expect(somarPedido({ dia: HOJE, pedidos: 3 }, HOJE)).toEqual({ dia: HOJE, pedidos: 4 });
  });
});

describe('chaveIaValida', () => {
  it('confere só o formato', () => {
    expect(chaveIaValida(`sk-ant-api03-${'a'.repeat(40)}`)).toBe(true);
    expect(chaveIaValida('sk-ant-curta')).toBe(false);
    expect(chaveIaValida(` sk-ant-api03-${'a'.repeat(40)}`)).toBe(false);
    expect(chaveIaValida(`sk-proj-${'a'.repeat(40)}`)).toBe(false);
  });
});
