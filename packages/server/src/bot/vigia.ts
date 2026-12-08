/** Considera o bot fora do ar se não falar com o Telegram por mais que isto. */
export const LIMITE_SEM_CONTATO_MS = 5 * 60_000;

/**
 * Confirma periodicamente que o bot fala com o Telegram (getMe). O /api/pronto usa
 * `saudavel()`, então o healthcheck do contêiner também cobre o bot.
 */
export function criarVigia(
  api: { getMe(): Promise<unknown> },
  opcoes: { intervaloMs?: number; agora?: () => number; aoFalhar?: (erro: unknown) => void } = {},
) {
  const agora = opcoes.agora ?? Date.now;
  let ultimoContato: number | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;

  async function verificar() {
    try {
      await api.getMe();
      ultimoContato = agora();
    } catch (erro) {
      opcoes.aoFalhar?.(erro);
    }
  }

  return {
    verificar,
    iniciar() {
      void verificar();
      timer = setInterval(() => void verificar(), opcoes.intervaloMs ?? 60_000);
      timer.unref();
    },
    parar() {
      if (timer) clearInterval(timer);
    },
    saudavel(): boolean {
      return ultimoContato !== null && agora() - ultimoContato <= LIMITE_SEM_CONTATO_MS;
    },
  };
}
