/**
 * O pedaço do `window.Telegram.WebApp` que o My Board usa. O objeto vem do script oficial
 * (https://telegram.org/js/telegram-web-app.js), carregado no index.html.
 * Referência: https://core.telegram.org/bots/webapps
 */
export interface WebApp {
  readonly initData: string;
  readonly colorScheme: 'light' | 'dark';
  readonly platform: string;
  /** Versão da API de Mini Apps que o Telegram do aparelho suporta, como "8.0". */
  readonly version: string;
  ready(): void;
  expand(): void;
  isVersionAtLeast(versao: string): boolean;
  readonly HapticFeedback: {
    impactOccurred(estilo: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
    notificationOccurred(tipo: 'error' | 'success' | 'warning'): void;
    selectionChanged(): void;
  };
  /** Bot API 8.0+. */
  addToHomeScreen?(): void;
  checkHomeScreenStatus?(callback: (status: 'unsupported' | 'unknown' | 'added' | 'missed') => void): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp };
  }
}

/** O WebApp, ou `null` fora do Telegram (navegador comum, script bloqueado). */
export function webApp(): WebApp | null {
  const app = window.Telegram?.WebApp;
  return app?.initData ? app : null;
}

/** Vibração curta, quando o aparelho e a versão do Telegram suportam. Nunca lança erro. */
export function vibrar(app: WebApp | null, tipo: 'sucesso' | 'toque' | 'erro'): void {
  try {
    if (!app?.isVersionAtLeast('6.1')) return;
    if (tipo === 'sucesso') app.HapticFeedback.notificationOccurred('success');
    else if (tipo === 'erro') app.HapticFeedback.notificationOccurred('error');
    else app.HapticFeedback.impactOccurred('light');
  } catch {
    // Vibração é enfeite: falhar aqui não pode atrapalhar a ação.
  }
}
