export interface Config {
  readonly databaseUrl: string;
  readonly host: string;
  readonly porta: number;
}

/** Lê a configuração do ambiente e falha cedo, com mensagem clara, se faltar algo. */
export function lerConfig(env: Readonly<Record<string, string | undefined>>): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Defina DATABASE_URL (veja .env.example).');

  const porta = Number(env.PORT ?? 8080);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error(`PORT inválida: ${env.PORT}`);

  // Fora do contêiner, só a própria máquina acessa. O compose define HOST=0.0.0.0.
  return { databaseUrl, host: env.HOST ?? '127.0.0.1', porta };
}
