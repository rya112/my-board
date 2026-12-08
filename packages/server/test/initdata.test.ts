import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { assinarInitData, VALIDADE_INIT_DATA_S, validarInitData } from '../src/http/initdata.ts';
import { initDataDe as assinado } from './apoio/initdata.ts';

const TOKEN = '123456:teste';
const AGORA = new Date('2026-12-08T12:00:00Z');
const AUTORIZADOS = new Set([111]);
const opcoes = { token: TOKEN, autorizados: AUTORIZADOS, agora: AGORA };
const initDataDe = (campos: Record<string, string>, token = TOKEN) => assinado(campos, token);

const segundos = (d: Date) => String(Math.floor(d.getTime() / 1000));
const CAMPOS = {
  auth_date: segundos(AGORA),
  query_id: 'AAH',
  user: JSON.stringify({ id: 111, first_name: 'R', language_code: 'pt-br' }),
};

describe('validarInitData', () => {
  it('aceita o que o Telegram assinou, para usuário autorizado', () => {
    expect(validarInitData(initDataDe(CAMPOS), opcoes)).toEqual({ ok: true, usuario: 111 });
  });

  it('segue a receita da documentação: chave de "WebAppData", campos em ordem alfabética unidos por \\n', () => {
    // Calculado à mão, passo a passo, para não depender da própria implementação.
    const chave = createHmac('sha256', 'WebAppData').update(TOKEN).digest();
    const esperado = createHmac('sha256', chave).update('auth_date=1\nquery_id=Q\nuser={"id":1}').digest('hex');
    expect(assinarInitData({ user: '{"id":1}', auth_date: '1', query_id: 'Q' }, TOKEN)).toBe(esperado);
  });

  it('recusa assinatura de outro token ou campo adulterado', () => {
    expect(validarInitData(initDataDe(CAMPOS, '999:outro'), opcoes)).toEqual({ ok: false, motivo: 'assinatura' });
    const adulterado = initDataDe(CAMPOS).replace('%22id%22%3A111', '%22id%22%3A112');
    expect(validarInitData(adulterado, opcoes)).toEqual({ ok: false, motivo: 'assinatura' });
  });

  it('recusa sem hash, hash malformado ou vazio', () => {
    for (const d of ['', 'auth_date=1', 'hash=abc', `${new URLSearchParams(CAMPOS)}&hash=${'z'.repeat(64)}`]) {
      expect(validarInitData(d, opcoes)).toEqual({ ok: false, motivo: 'formato' });
    }
  });

  it(`expira depois de ${VALIDADE_INIT_DATA_S / 60} minutos`, () => {
    const antigo = { ...CAMPOS, auth_date: segundos(new Date(AGORA.getTime() - (VALIDADE_INIT_DATA_S + 1) * 1000)) };
    expect(validarInitData(initDataDe(antigo), opcoes)).toEqual({ ok: false, motivo: 'expirado' });
    const futuro = { ...CAMPOS, auth_date: segundos(new Date(AGORA.getTime() + 10 * 60_000)) };
    expect(validarInitData(initDataDe(futuro), opcoes)).toEqual({ ok: false, motivo: 'expirado' });
  });

  it('recusa usuário fora da lista, ou sem usuário', () => {
    const outro = { ...CAMPOS, user: JSON.stringify({ id: 222, first_name: 'X' }) };
    expect(validarInitData(initDataDe(outro), opcoes)).toEqual({ ok: false, motivo: 'usuario' });
    const { user: _, ...semUsuario } = CAMPOS;
    expect(validarInitData(initDataDe(semUsuario), opcoes)).toEqual({ ok: false, motivo: 'usuario' });
  });
});
