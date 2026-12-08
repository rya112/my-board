import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/http.ts';
import { initDataDe } from './apoio/initdata.ts';
import { repositorioEmMemoria } from './apoio/tarefas-memoria.ts';

const TOKEN = '123456:teste';
// 12:00 de 8/12 em São Paulo.
const AGORA = new Date('2026-12-08T15:00:00Z');
const autorizado = initDataDe(
  { auth_date: String(Math.floor(AGORA.getTime() / 1000)), user: JSON.stringify({ id: 111, first_name: 'R' }) },
  TOKEN,
);

describe('API do Mini App', () => {
  let pasta: string;
  let memoria: ReturnType<typeof repositorioEmMemoria>;
  let app: ReturnType<typeof criarApp>;
  let logs: string[];

  beforeAll(async () => {
    pasta = await mkdtemp(join(tmpdir(), 'myboard-miniapp-'));
    await mkdir(join(pasta, 'assets'));
    await writeFile(join(pasta, 'index.html'), '<!doctype html><title>My Board</title>');
    await writeFile(join(pasta, 'assets', 'app.js'), 'console.log(1)');
  });
  afterAll(() => rm(pasta, { recursive: true, force: true }));

  beforeEach(() => {
    memoria = repositorioEmMemoria();
    logs = [];
    app = criarApp({
      bancoPronto: async () => true,
      miniApp: {
        token: TOKEN,
        autorizados: new Set([111]),
        tarefas: memoria.repo,
        fuso: 'America/Sao_Paulo',
        agora: () => AGORA,
        pastaEstatica: pasta,
        log: (m) => logs.push(m),
      },
    });
  });

  const pedir = (caminho: string, init: RequestInit = {}, initData = autorizado) =>
    app.request(caminho, { ...init, headers: { authorization: `tma ${initData}`, 'content-type': 'application/json', ...init.headers } });

  describe('autenticação', () => {
    it('sem initData, ou com outro esquema, 401', async () => {
      expect((await app.request('/api/hoje')).status).toBe(401);
      expect((await app.request('/api/hoje', { headers: { authorization: `Bearer ${autorizado}` } })).status).toBe(401);
    });

    it('initData de outro bot: 401 nao-autorizado', async () => {
      const r = await pedir('/api/hoje', {}, initDataDe({ auth_date: '1', user: '{"id":111}' }, '999:outro'));
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ erro: 'nao-autorizado' });
    });

    it('sessão antiga: 401 sessao-expirada, para a tela pedir que reabra', async () => {
      const velho = initDataDe({ auth_date: String(Math.floor(AGORA.getTime() / 1000) - 2 * 3600), user: '{"id":111}' }, TOKEN);
      const r = await pedir('/api/hoje', {}, velho);
      expect(await r.json()).toEqual({ erro: 'sessao-expirada' });
    });

    it('usuário fora da lista: 401 e registro no log, sem o initData', async () => {
      const intruso = initDataDe({ auth_date: String(Math.floor(AGORA.getTime() / 1000)), user: '{"id":222}' }, TOKEN);
      expect((await pedir('/api/hoje', {}, intruso)).status).toBe(401);
      expect(logs).toEqual(['Mini App aberto por um usuário não autorizado, recusado.']);
    });

    it('saúde e prontidão continuam abertas', async () => {
      expect((await app.request('/api/saude')).status).toBe(200);
      expect((await app.request('/api/pronto')).status).toBe(200);
    });
  });

  it('GET /api/hoje: o dia em São Paulo, abertas, feitas e sem prazo', async () => {
    const a = await memoria.repo.criar({ titulo: 'Atrasada', prazo: '2026-12-05', origem: 't' });
    const b = await memoria.repo.criar({ titulo: 'Hoje', prazo: '2026-12-08', origem: 't' });
    await memoria.repo.criar({ titulo: 'Amanhã', prazo: '2026-12-09', origem: 't' });
    await memoria.repo.criar({ titulo: 'Sem prazo', prazo: null, origem: 't' });
    await memoria.repo.concluir(b.id);

    const r = await pedir('/api/hoje');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      dia: '2026-12-08',
      abertas: [{ id: a.id, titulo: 'Atrasada', esforco: 'M', prazo: '2026-12-05' }],
      feitas: [{ id: b.id, titulo: 'Hoje', esforco: 'M', prazo: '2026-12-08' }],
      semPrazo: 1,
    });
  });

  it('concluir, e de novo: 404', async () => {
    const t = await memoria.repo.criar({ titulo: 'X', prazo: '2026-12-08', origem: 't' });
    expect((await pedir(`/api/tarefas/${t.id}/concluir`, { method: 'POST' })).status).toBe(200);
    const r = await pedir(`/api/tarefas/${t.id}/concluir`, { method: 'POST' });
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ erro: 'tarefa-nao-aberta' });
  });

  it('adiar vai para amanhã por padrão, ou para a data dada', async () => {
    const t = await memoria.repo.criar({ titulo: 'X', prazo: '2026-12-08', origem: 't' });
    const r = await pedir(`/api/tarefas/${t.id}/adiar`, { method: 'POST', body: '{}' });
    expect(await r.json()).toMatchObject({ tarefa: { prazo: '2026-12-09' } });
    await pedir(`/api/tarefas/${t.id}/adiar`, { method: 'POST', body: JSON.stringify({ prazo: '2026-12-15' }) });
    expect(memoria.tarefas.get(t.id)?.prazo).toBe('2026-12-15');
    expect((await pedir(`/api/tarefas/${t.id}/adiar`, { method: 'POST', body: '{"prazo":"amanhã"}' })).status).toBe(400);
  });

  it('editar título e prazo; recusa título vazio, data inválida, campo estranho ou corpo vazio', async () => {
    const t = await memoria.repo.criar({ titulo: 'Velho', prazo: '2026-12-08', origem: 't' });
    const ok = await pedir(`/api/tarefas/${t.id}`, { method: 'PATCH', body: JSON.stringify({ titulo: '  Novo  ', prazo: null }) });
    expect(await ok.json()).toEqual({ tarefa: { id: t.id, titulo: 'Novo', esforco: 'M', prazo: null } });

    for (const corpo of ['{"titulo":"   "}', '{"prazo":"2026-02-30"}', '{"estado":"concluida"}', '{}', 'não é json']) {
      expect((await pedir(`/api/tarefas/${t.id}`, { method: 'PATCH', body: corpo })).status).toBe(400);
    }
    expect((await pedir(`/api/tarefas/${t.id}`, { method: 'PATCH', body: JSON.stringify({ titulo: 'x'.repeat(201) }) })).status).toBe(400);
  });

  it('corpo grande demais é recusado', async () => {
    const t = await memoria.repo.criar({ titulo: 'X', prazo: '2026-12-08', origem: 't' });
    const r = await pedir(`/api/tarefas/${t.id}`, { method: 'PATCH', body: JSON.stringify({ titulo: 'x'.repeat(10_000) }) });
    expect(r.status).toBe(413);
  });

  describe('arquivos do Mini App', () => {
    it('serve o index em /app/ e os assets, com política de conteúdo restrita', async () => {
      const r = await app.request('/app/');
      expect(r.status).toBe(200);
      expect(await r.text()).toContain('My Board');
      const csp = r.headers.get('content-security-policy') ?? '';
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("script-src 'self' https://telegram.org");
      expect(csp).toContain("frame-ancestors 'self' https://web.telegram.org");
      expect(r.headers.get('x-frame-options')).toBeNull();
      expect((await app.request('/app/assets/app.js')).status).toBe(200);
    });

    it('/app redireciona para /app/; caminho fora da pasta não vaza', async () => {
      const r = await app.request('/app');
      expect(r.status).toBe(302);
      expect(r.headers.get('location')).toBe('/app/');
      expect((await app.request('/app/../package.json')).status).toBe(404);
      expect((await app.request('/app/%2e%2e/package.json')).status).toBe(404);
    });
  });

  it('sem bot configurado, nem API nem arquivos do Mini App', async () => {
    const semBot = criarApp({ bancoPronto: async () => true });
    expect((await semBot.request('/api/hoje')).status).toBe(404);
    expect((await semBot.request('/app/')).status).toBe(404);
  });
});
