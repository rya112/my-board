import { FUSO_PADRAO } from '@my-board/core';

export interface ConfigTelegram {
  readonly token: string;
  readonly chatsAutorizados: ReadonlySet<number>;
}

export interface Config {
  readonly databaseUrl: string;
  readonly host: string;
  readonly porta: number;
  readonly fuso: string;
  /** `null`: bot desligado (sem TELEGRAM_BOT_TOKEN). */
  readonly telegram: ConfigTelegram | null;
}

function lerTelegram(env: Readonly<Record<string, string | undefined>>): ConfigTelegram | null {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return null;

  const ids = (env.TELEGRAM_ALLOWED_CHAT_IDS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  // Bot ligado sem lista de chats responderia a qualquer pessoa: melhor não subir.
  if (ids.length === 0) throw new Error('TELEGRAM_BOT_TOKEN definido sem TELEGRAM_ALLOWED_CHAT_IDS (veja docs/telegram.md).');
  const invalidos = ids.filter((id) => !/^-?\d+$/.test(id));
  if (invalidos.length > 0) throw new Error(`TELEGRAM_ALLOWED_CHAT_IDS com valor inválido: ${invalidos.join(', ')}`);

  return { token, chatsAutorizados: new Set(ids.map(Number)) };
}

/** Lê a configuração do ambiente e falha cedo, com mensagem clara, se faltar algo. */
export function lerConfig(env: Readonly<Record<string, string | undefined>>): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Defina DATABASE_URL (veja .env.example).');

  const porta = Number(env.PORT ?? 8080);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error(`PORT inválida: ${env.PORT}`);

  const fuso = env.MYBOARD_FUSO ?? FUSO_PADRAO;
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: fuso });
  } catch {
    throw new Error(`MYBOARD_FUSO inválido: ${fuso}`);
  }

  // Fora do contêiner, só a própria máquina acessa. O compose define HOST=0.0.0.0.
  return { databaseUrl, host: env.HOST ?? '127.0.0.1', porta, fuso, telegram: lerTelegram(env) };
}
