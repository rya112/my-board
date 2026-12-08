import { serve } from '@hono/node-server';
import { type Subprojeto, subprojetoAtivo } from '@my-board/core';
import { finance } from '@my-board/finance';
import { trip } from '@my-board/trip';
import { lerConfig } from './config.ts';
import { criarBanco } from './db/cliente.ts';
import { criarApp } from './http.ts';

const config = lerConfig(process.env);
const banco = criarBanco(config.databaseUrl);

const subprojetos: readonly Subprojeto[] = [finance, trip];
const ativos = subprojetos.filter((s) => subprojetoAtivo(s, process.env)).map((s) => s.nome);

const servidor = serve({ fetch: criarApp({ bancoPronto: banco.pronto }).fetch, hostname: config.host, port: config.porta }, () => {
  console.log(
    `My Board em http://${config.host}:${config.porta} · subprojetos ativos: ${ativos.length > 0 ? ativos.join(', ') : 'nenhum'}`,
  );
});

let encerrando = false;
async function encerrar(sinal: string) {
  if (encerrando) return;
  encerrando = true;
  console.log(`${sinal} recebido, encerrando.`);
  servidor.close();
  await banco.fechar();
  process.exit(0);
}
process.on('SIGTERM', () => void encerrar('SIGTERM'));
process.on('SIGINT', () => void encerrar('SIGINT'));
