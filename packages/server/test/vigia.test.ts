import { describe, expect, it } from 'vitest';
import { criarVigia, LIMITE_SEM_CONTATO_MS } from '../src/bot/vigia.ts';

describe('vigia do bot', () => {
  it('fica saudável depois de um getMe e deixa de ficar após o limite', async () => {
    let agora = 0;
    const vigia = criarVigia({ getMe: async () => ({}) }, { agora: () => agora });
    expect(vigia.saudavel()).toBe(false);
    await vigia.verificar();
    expect(vigia.saudavel()).toBe(true);
    agora += LIMITE_SEM_CONTATO_MS + 1;
    expect(vigia.saudavel()).toBe(false);
  });

  it('falha no getMe não conta como contato', async () => {
    const erros: unknown[] = [];
    const vigia = criarVigia(
      {
        getMe: async () => {
          throw new Error('rede');
        },
      },
      { aoFalhar: (e) => erros.push(e) },
    );
    await vigia.verificar();
    expect(vigia.saudavel()).toBe(false);
    expect(erros).toHaveLength(1);
  });
});
