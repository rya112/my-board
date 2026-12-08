import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/http.ts';

describe('API de saúde', () => {
  it('/api/saude responde sem olhar o banco', async () => {
    const app = criarApp({ bancoPronto: () => Promise.reject(new Error('não deveria ser chamado')) });
    expect((await app.request('/api/saude')).status).toBe(200);
  });

  it('/api/pronto: banco no ar e bot desligado', async () => {
    const r = await criarApp({ bancoPronto: async () => true }).request('/api/pronto');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, banco: true, bot: 'desligado' });
  });

  it('/api/pronto: 503 sem banco', async () => {
    const r = await criarApp({ bancoPronto: async () => false }).request('/api/pronto');
    expect(r.status).toBe(503);
  });

  it('/api/pronto: 503 com o bot sem contato com o Telegram', async () => {
    const ok = await criarApp({ bancoPronto: async () => true, botPronto: () => true }).request('/api/pronto');
    expect(await ok.json()).toEqual({ ok: true, banco: true, bot: 'ok' });
    const sem = await criarApp({ bancoPronto: async () => true, botPronto: () => false }).request('/api/pronto');
    expect(sem.status).toBe(503);
    expect(await sem.json()).toEqual({ ok: false, banco: true, bot: 'sem contato' });
  });
});
