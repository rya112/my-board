import { FUSO_PADRAO } from '@my-board/core';
import { CAMINHO_ROTINA_PADRAO } from './avisos/rotina.ts';
import { MODELO_PADRAO } from './captura/interpretador.ts';
import { LIMITE_DIARIO_PADRAO } from './captura/servico.ts';

export interface ConfigTelegram {
  readonly token: string;
  readonly chatsAutorizados: ReadonlySet<number>;
}

export interface ConfigIa {
  readonly apiKey: string;
  readonly modelo: string;
  /** Propostas montadas pela IA a cada 24 h; acima disso, proposta simples. */
  readonly limiteDiario: number;
}

export interface Config {
  readonly databaseUrl: string;
  readonly host: string;
  readonly porta: number;
  readonly fuso: string;
  /** `null`: bot desligado (sem TELEGRAM_BOT_TOKEN). */
  readonly telegram: ConfigTelegram | null;
  /** `null`: captura sem IA (sem ANTHROPIC_API_KEY). */
  readonly ia: ConfigIa | null;
  /** Caminho do rotina.yaml (horários dos avisos e férias). */
  readonly rotina: string;
  /** Endereço do Mini App, para o botão do resumo da manhã (#9/#10). Sem ele, sem botão. */
  readonly miniAppUrl: string | null;
}

function lerMiniAppUrl(env: Readonly<Record<string, string | undefined>>): string | null {
  const bruto = env.MYBOARD_MINIAPP_URL?.trim();
  if (!bruto) return null;
  // O Telegram só abre Mini Apps por HTTPS.
  if (!URL.canParse(bruto) || new URL(bruto).protocol !== 'https:') throw new Error(`MYBOARD_MINIAPP_URL precisa ser https://: ${bruto}`);
  return bruto;
}

function lerIa(env: Readonly<Record<string, string | undefined>>): ConfigIa | null {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return null;
  const modelo = env.MYBOARD_IA_MODELO?.trim() || MODELO_PADRAO;
  const bruto = env.MYBOARD_IA_LIMITE_DIARIO?.trim();
  const limiteDiario = bruto ? Number(bruto) : LIMITE_DIARIO_PADRAO;
  if (!Number.isInteger(limiteDiario) || limiteDiario < 0) throw new Error(`MYBOARD_IA_LIMITE_DIARIO inválido: ${bruto}`);
  return { apiKey, modelo, limiteDiario };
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
  return {
    databaseUrl,
    host: env.HOST ?? '127.0.0.1',
    porta,
    fuso,
    telegram: lerTelegram(env),
    ia: lerIa(env),
    rotina: env.MYBOARD_ROTINA?.trim() || CAMINHO_ROTINA_PADRAO,
    miniAppUrl: lerMiniAppUrl(env),
  };
}
