import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/http.ts';

describe('API de saúde', () => {
  it('/api/saude responde sem olhar o banco', async () => {
    const app = criarApp({ bancoPronto: () => Promise.reject(new Error('não deveria ser chamado')) });
    const r = await app.request('/api/saude');
    expect(r.status).toBe(200);
  });

  it('/api/pronto dá 200 com o banco no ar e 503 sem ele', async () => {
    expect((await criarApp({ bancoPronto: async () => true }).request('/api/pronto')).status).toBe(200);
    const fora = await criarApp({ bancoPronto: async () => false }).request('/api/pronto');
    expect(fora.status).toBe(503);
    expect(await fora.json()).toEqual({ ok: false, banco: false });
  });
});
