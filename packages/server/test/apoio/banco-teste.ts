import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { type Banco, criarBanco } from '../../src/db/cliente.ts';
import { migrar } from '../../src/db/migrar.ts';

/**
 * Testes de integração usam Postgres de verdade: cada arquivo cria um banco descartável
 * a partir de TEST_DATABASE_URL e o apaga no fim. Sem a variável, os testes são pulados;
 * no CI, MYBOARD_REQUIRE_DB=1 obriga a rodar.
 */
export const URL_ADMIN = process.env.TEST_DATABASE_URL;
if (!URL_ADMIN && process.env.MYBOARD_REQUIRE_DB === '1') {
  throw new Error('MYBOARD_REQUIRE_DB=1, mas TEST_DATABASE_URL não está definida.');
}
export const SEM_BANCO = !URL_ADMIN;

export interface BancoDeTeste {
  readonly banco: Banco;
  readonly url: string;
  encerrar(): Promise<void>;
}

export async function criarBancoDeTeste(): Promise<BancoDeTeste> {
  if (!URL_ADMIN) throw new Error('TEST_DATABASE_URL não definida.');
  const nome = `myboard_teste_${randomUUID().replaceAll('-', '')}`;
  const admin = postgres(URL_ADMIN, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${nome}`);
  const u = new URL(URL_ADMIN);
  u.pathname = `/${nome}`;
  const url = u.toString();
  await migrar(url);
  const banco = criarBanco(url, { maxConexoes: 2 });
  return {
    banco,
    url,
    async encerrar() {
      await banco.fechar();
      await admin.unsafe(`drop database if exists ${nome} with (force)`);
      await admin.end({ timeout: 5 });
    },
  };
}
