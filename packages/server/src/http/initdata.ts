import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Validação do `initData` do Mini App, como o Telegram documenta
 * (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app):
 *
 *   chave = HMAC-SHA256(chave "WebAppData", mensagem token do bot)
 *   hash  = hex(HMAC-SHA256(chave, campos exceto hash, em ordem alfabética, "k=v" unidos por \n))
 *
 * Só quem tem o token do bot consegue assinar, então um initData válido prova que o
 * Telegram abriu o Mini App para aquele usuário.
 */

/** O Mini App fica aberto enquanto se usa; depois disso, é preciso reabri-lo. */
export const VALIDADE_INIT_DATA_S = 60 * 60;

export type ResultadoInitData =
  | { readonly ok: true; readonly usuario: number }
  | { readonly ok: false; readonly motivo: 'formato' | 'assinatura' | 'expirado' | 'usuario' };

export function assinarInitData(campos: Record<string, string>, token: string): string {
  const chave = createHmac('sha256', 'WebAppData').update(token).digest();
  const verificacao = Object.keys(campos)
    .sort()
    .map((k) => `${k}=${campos[k]}`)
    .join('\n');
  return createHmac('sha256', chave).update(verificacao).digest('hex');
}

export function validarInitData(
  initData: string,
  opcoes: { token: string; autorizados: ReadonlySet<number>; agora: Date; validadeS?: number },
): ResultadoInitData {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return { ok: false, motivo: 'formato' };

  const campos: Record<string, string> = {};
  for (const [k, v] of params) if (k !== 'hash') campos[k] = v;

  const esperado = Buffer.from(assinarInitData(campos, opcoes.token), 'hex');
  if (!timingSafeEqual(esperado, Buffer.from(hash, 'hex'))) return { ok: false, motivo: 'assinatura' };

  // Só depois da assinatura: antes dela, nenhum campo é confiável.
  const authDate = Number(campos.auth_date);
  if (!Number.isInteger(authDate)) return { ok: false, motivo: 'formato' };
  const idade = opcoes.agora.getTime() / 1000 - authDate;
  // Um pouco de folga para relógios adiantados.
  if (idade > (opcoes.validadeS ?? VALIDADE_INIT_DATA_S) || idade < -60) return { ok: false, motivo: 'expirado' };

  let usuario: unknown;
  try {
    usuario = (JSON.parse(campos.user ?? 'null') as { id?: unknown } | null)?.id;
  } catch {
    return { ok: false, motivo: 'formato' };
  }
  if (typeof usuario !== 'number' || !opcoes.autorizados.has(usuario)) return { ok: false, motivo: 'usuario' };
  return { ok: true, usuario };
}
