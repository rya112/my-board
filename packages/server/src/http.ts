import { fileURLToPath } from 'node:url';
import { serveStatic } from '@hono/node-server/serve-static';
import { dataValida, diaNoFuso, MAX_TITULO, somarDias } from '@my-board/core';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';
import { validarInitData } from './http/initdata.ts';
import type { RepositorioTarefas } from './tarefas/repositorio.ts';

/** O Mini App compilado (npm run build). No contêiner: /app/packages/miniapp/dist. */
export const PASTA_MINIAPP = fileURLToPath(new URL('../../miniapp/dist', import.meta.url));

export interface DependenciasMiniApp {
  /** Token do bot: é a chave que assina o initData. */
  readonly token: string;
  /** Usuários do Telegram que podem usar o Mini App (os mesmos chats autorizados do bot). */
  readonly autorizados: ReadonlySet<number>;
  readonly tarefas: RepositorioTarefas;
  readonly fuso: string;
  readonly agora?: () => Date;
  readonly pastaEstatica?: string;
  readonly log?: (mensagem: string) => void;
}

export interface DependenciasHttp {
  /** true se o banco responde. */
  readonly bancoPronto: () => Promise<boolean>;
  /** Estado do bot; ausente quando o bot está desligado. */
  readonly botPronto?: () => boolean;
  /** Mini App e a API dele; ausente quando o bot está desligado (sem token não há como autenticar). */
  readonly miniApp?: DependenciasMiniApp;
}

const Edicao = z
  .strictObject({
    titulo: z.string().trim().min(1).max(MAX_TITULO).optional(),
    prazo: z.string().refine(dataValida).nullable().optional(),
  })
  .refine((e) => e.titulo !== undefined || e.prazo !== undefined);

const Adiamento = z.strictObject({ prazo: z.string().refine(dataValida).optional() });

async function lerJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return undefined;
  }
}

function rotasMiniApp(app: Hono, deps: DependenciasMiniApp) {
  const agora = deps.agora ?? (() => new Date());
  const log = deps.log ?? console.log;
  const hoje = () => diaNoFuso(agora(), deps.fuso);
  const { tarefas } = deps;

  // A API só responde a quem o Telegram identificou: cabeçalho "Authorization: tma <initData>".
  const api = new Hono();
  api.use(bodyLimit({ maxSize: 4 * 1024 }));
  api.use(async (c, proximo) => {
    const cabecalho = c.req.header('authorization') ?? '';
    const initData = cabecalho.startsWith('tma ') ? cabecalho.slice(4) : '';
    const r = validarInitData(initData, { token: deps.token, autorizados: deps.autorizados, agora: agora() });
    if (!r.ok) {
      // Usuário fora da lista é registrado (como no bot); o initData em si nunca vai para o log.
      if (r.motivo === 'usuario') log('Mini App aberto por um usuário não autorizado, recusado.');
      return c.json({ erro: r.motivo === 'expirado' ? 'sessao-expirada' : 'nao-autorizado' }, 401);
    }
    await proximo();
  });

  api.get('/hoje', async (c) => {
    const dia = hoje();
    const [doDia, feitas] = await Promise.all([tarefas.doDia(dia), tarefas.feitasNoDia(dia, deps.fuso)]);
    return c.json({ dia, abertas: doDia.tarefas, feitas, semPrazo: doDia.semPrazo });
  });

  const naoAberta = (c: Context) => c.json({ erro: 'tarefa-nao-aberta' }, 404);
  const invalido = (c: Context) => c.json({ erro: 'dados-invalidos' }, 400);

  api.post('/tarefas/:id/concluir', async (c) => {
    const tarefa = await tarefas.concluir(c.req.param('id'));
    return tarefa ? c.json({ tarefa }) : naoAberta(c);
  });

  api.post('/tarefas/:id/adiar', async (c) => {
    const corpo = Adiamento.safeParse((await lerJson(c)) ?? {});
    if (!corpo.success) return invalido(c);
    const tarefa = await tarefas.adiar(c.req.param('id'), corpo.data.prazo ?? somarDias(hoje(), 1));
    return tarefa ? c.json({ tarefa }) : naoAberta(c);
  });

  api.patch('/tarefas/:id', async (c) => {
    const corpo = Edicao.safeParse(await lerJson(c));
    if (!corpo.success) return invalido(c);
    const { titulo, prazo } = corpo.data;
    const tarefa = await tarefas.editar(c.req.param('id'), {
      ...(titulo !== undefined ? { titulo } : {}),
      ...(prazo !== undefined ? { prazo } : {}),
    });
    return tarefa ? c.json({ tarefa }) : naoAberta(c);
  });

  app.route('/api', api);

  // O Mini App em si: arquivos estáticos, com política de conteúdo restrita.
  app.use(
    '/app/*',
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        // O script do Telegram é a ponte entre a página e o app do Telegram (tema, botões, vibração).
        scriptSrc: ["'self'", 'https://telegram.org'],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
        // O Telegram Web abre o Mini App num iframe; ninguém mais pode.
        frameAncestors: ["'self'", 'https://web.telegram.org'],
      },
      xFrameOptions: false,
      crossOriginResourcePolicy: 'same-origin',
    }),
  );
  app.get('/app', (c) => c.redirect('/app/'));
  app.use(
    '/app/*',
    serveStatic({ root: deps.pastaEstatica ?? PASTA_MINIAPP, rewriteRequestPath: (caminho) => caminho.replace(/^\/app/, '') }),
  );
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

  if (deps.miniApp) rotasMiniApp(app, deps.miniApp);

  return app;
}
