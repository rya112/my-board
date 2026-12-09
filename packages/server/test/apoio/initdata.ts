import { assinarInitData } from '../../src/http/initdata.ts';

/** Monta um initData como o Telegram mandaria, assinado com o token dado. */
export function initDataDe(campos: Record<string, string>, token: string): string {
  const params = new URLSearchParams(campos);
  params.set('hash', assinarInitData(campos, token));
  return params.toString();
}
