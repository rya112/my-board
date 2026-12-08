import { describe, expect, it } from 'vitest';
import { lerConfig } from '../src/config.ts';

const BASE = { DATABASE_URL: 'postgres://x' };

describe('lerConfig', () => {
  it('exige DATABASE_URL', () => {
    expect(() => lerConfig({})).toThrow(/DATABASE_URL/);
  });

  it('padrões: 127.0.0.1:8080, São Paulo, bot desligado', () => {
    expect(lerConfig(BASE)).toEqual({
      databaseUrl: 'postgres://x',
      host: '127.0.0.1',
      porta: 8080,
      fuso: 'America/Sao_Paulo',
      telegram: null,
      ia: null,
      rotina: expect.stringMatching(/config[\\/]rotina\.yaml$/),
      miniAppUrl: null,
    });
  });

  it('rotina e Mini App configuráveis; Mini App só por https', () => {
    const c = lerConfig({ ...BASE, MYBOARD_ROTINA: '/etc/rotina.yaml', MYBOARD_MINIAPP_URL: 'https://my-board.exemplo.ts.net/app' });
    expect(c.rotina).toBe('/etc/rotina.yaml');
    expect(c.miniAppUrl).toBe('https://my-board.exemplo.ts.net/app');
    expect(() => lerConfig({ ...BASE, MYBOARD_MINIAPP_URL: 'http://192.168.0.10:8090' })).toThrow(/https/);
    expect(() => lerConfig({ ...BASE, MYBOARD_MINIAPP_URL: 'não é url' })).toThrow(/https/);
  });

  it('IA com chave: modelo e limite padrão, ou os configurados', () => {
    expect(lerConfig({ ...BASE, ANTHROPIC_API_KEY: ' sk-x ' }).ia).toEqual({
      apiKey: 'sk-x',
      modelo: 'claude-haiku-5-5',
      limiteDiario: 50,
    });
    expect(
      lerConfig({ ...BASE, ANTHROPIC_API_KEY: 'sk-x', MYBOARD_IA_MODELO: 'claude-sonnet-5-5', MYBOARD_IA_LIMITE_DIARIO: '0' }).ia,
    ).toEqual({ apiKey: 'sk-x', modelo: 'claude-sonnet-5-5', limiteDiario: 0 });
  });

  it('recusa limite diário inválido', () => {
    expect(() => lerConfig({ ...BASE, ANTHROPIC_API_KEY: 'sk-x', MYBOARD_IA_LIMITE_DIARIO: '-1' })).toThrow(/LIMITE_DIARIO/);
    expect(() => lerConfig({ ...BASE, ANTHROPIC_API_KEY: 'sk-x', MYBOARD_IA_LIMITE_DIARIO: 'muito' })).toThrow(/LIMITE_DIARIO/);
  });

  it('recusa porta e fuso inválidos', () => {
    expect(() => lerConfig({ ...BASE, PORT: 'abc' })).toThrow(/PORT/);
    expect(() => lerConfig({ ...BASE, PORT: '70000' })).toThrow(/PORT/);
    expect(() => lerConfig({ ...BASE, MYBOARD_FUSO: 'Marte/Olympus' })).toThrow(/MYBOARD_FUSO/);
  });

  it('bot com token e chats autorizados', () => {
    const config = lerConfig({ ...BASE, TELEGRAM_BOT_TOKEN: '123:abc', TELEGRAM_ALLOWED_CHAT_IDS: '111, 222' });
    expect(config.telegram?.token).toBe('123:abc');
    expect([...(config.telegram?.chatsAutorizados ?? [])]).toEqual([111, 222]);
  });

  it('não sobe bot com token e sem lista de chats', () => {
    expect(() => lerConfig({ ...BASE, TELEGRAM_BOT_TOKEN: '123:abc' })).toThrow(/TELEGRAM_ALLOWED_CHAT_IDS/);
    expect(() => lerConfig({ ...BASE, TELEGRAM_BOT_TOKEN: '123:abc', TELEGRAM_ALLOWED_CHAT_IDS: ' , ' })).toThrow(
      /TELEGRAM_ALLOWED_CHAT_IDS/,
    );
    expect(() => lerConfig({ ...BASE, TELEGRAM_BOT_TOKEN: '123:abc', TELEGRAM_ALLOWED_CHAT_IDS: '111,abc' })).toThrow(/abc/);
  });
});
