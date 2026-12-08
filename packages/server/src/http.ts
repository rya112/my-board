import { Hono } from 'hono';

export interface DependenciasHttp {
  /** true se o banco responde. */
  readonly bancoPronto: () => Promise<boolean>;
  /** Estado do bot; ausente quando o bot está desligado. */
  readonly botPronto?: () => boolean;
}

export function criarApp(deps: DependenciasHttp) {
  const app = new Hono();

  // Vivo: o processo responde. Não toca no banco.
  app.get('/api/saude', (c) => c.json({ ok: true }));

  // Pronto: banco no ar e, com o bot ligado, contato recente com o Telegram.
  // É o que o healthcheck do contêiner consulta.
  app.get('/api/pronto', async (c) => {
    const banco = await deps.bancoPronto();
    const bot = deps.botPronto ? (deps.botPronto() ? 'ok' : 'sem contato') : 'desligado';
    const ok = banco && bot !== 'sem contato';
    return c.json({ ok, banco, bot }, ok ? 200 : 503);
  });

  return app;
}
