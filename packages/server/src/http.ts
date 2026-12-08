import { Hono } from 'hono';

export interface DependenciasHttp {
  /** true se o banco responde. */
  readonly bancoPronto: () => Promise<boolean>;
}

export function criarApp(deps: DependenciasHttp) {
  const app = new Hono();

  // Vivo: o processo responde. Não toca no banco.
  app.get('/api/saude', (c) => c.json({ ok: true }));

  // Pronto: consegue atender (banco no ar). Usado pelo healthcheck do contêiner.
  app.get('/api/pronto', async (c) => {
    const banco = await deps.bancoPronto();
    return c.json({ ok: banco, banco }, banco ? 200 : 503);
  });

  return app;
}
