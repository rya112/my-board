import { describe, expect, it } from 'vitest';
import { lerConfig } from '../src/config.ts';

describe('lerConfig', () => {
  it('exige DATABASE_URL', () => {
    expect(() => lerConfig({})).toThrow(/DATABASE_URL/);
  });

  it('usa 127.0.0.1:8080 por padrão', () => {
    expect(lerConfig({ DATABASE_URL: 'postgres://x' })).toEqual({ databaseUrl: 'postgres://x', host: '127.0.0.1', porta: 8080 });
  });

  it('recusa porta inválida', () => {
    expect(() => lerConfig({ DATABASE_URL: 'postgres://x', PORT: 'abc' })).toThrow(/PORT/);
    expect(() => lerConfig({ DATABASE_URL: 'postgres://x', PORT: '70000' })).toThrow(/PORT/);
  });
});
