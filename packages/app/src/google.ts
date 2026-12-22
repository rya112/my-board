/**
 * The tasks from Google Tasks, read-only. The login and the requests live in
 * GoogleTasksPlugin.java: the token never comes through here, and the plugin only does GET on
 * tasks.googleapis.com. In the browser (development and tests), a sample account.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { addDays, type Page, parseTaskListsPage, parseTasksPage, type Task } from '@my-board/core';
import type { AppStorage } from './storage.ts';

export type FailureReason = 'cancelled' | 'reconnect' | 'offline' | 'not-registered' | 'api-disabled' | 'failed';

const MESSAGE: Record<FailureReason, string> = {
  cancelled: 'O vínculo não foi concluído.',
  reconnect: 'O Google pediu para vincular a conta de novo.',
  offline: 'Sem conexão com o Google agora.',
  'not-registered': 'O Google não reconheceu este app. Confira o cadastro no Google Cloud (nome do pacote e SHA-1).',
  'api-disabled': 'O Google recusou a leitura. Confira se a Google Tasks API está ativada no Google Cloud.',
  failed: 'Não foi possível ler as tarefas do Google agora.',
};

export class GoogleError extends Error {
  readonly reason: FailureReason;
  constructor(reason: FailureReason) {
    super(MESSAGE[reason]);
    this.reason = reason;
  }
}

export interface GoogleResponse {
  /** HTTP status; 0 when offline. */
  readonly status: number;
  readonly body: string;
}

/** What the native side offers. */
export interface GoogleTasksPlugin {
  /** Opens Google's screen if the permission has not been given yet. */
  connect(): Promise<void>;
  /** Removes the app's access from the Google account; `revoked` tells whether Google confirmed. */
  disconnect(): Promise<{ revoked: boolean }>;
  taskLists(options: { pageToken?: string }): Promise<GoogleResponse>;
  tasks(options: { listId: string; pageToken?: string }): Promise<GoogleResponse>;
}

export interface GoogleTasks {
  connect(): Promise<void>;
  disconnect(): Promise<{ revoked: boolean }>;
  /** All open tasks, from all lists. Throws `GoogleError`. */
  read(): Promise<Task[]>;
}

/** Guards against a response that never ends: 50 pages are 5,000 tasks in one list. */
export const MAX_PAGES = 50;

const REASON_BY_CODE: Record<string, FailureReason> = {
  CANCELLED: 'cancelled',
  RECONNECT: 'reconnect',
  OFFLINE: 'offline',
  NOT_REGISTERED: 'not-registered',
};

function toGoogleError(e: unknown): GoogleError {
  if (e instanceof GoogleError) return e;
  return new GoogleError(REASON_BY_CODE[(e as { code?: string } | null)?.code ?? ''] ?? 'failed');
}

function bodyOrThrow({ status, body }: GoogleResponse): string {
  if (status === 200) return body;
  if (status === 0) throw new GoogleError('offline');
  if (status === 401) throw new GoogleError('reconnect');
  // 403 is also used for too many requests, which goes away by itself.
  if (status === 403 && !/rateLimitExceeded|quotaExceeded/i.test(body)) throw new GoogleError('api-disabled');
  throw new GoogleError('failed');
}

async function readAllPages<T>(request: (pageToken?: string) => Promise<GoogleResponse>, parse: (body: string) => Page<T>): Promise<T[]> {
  const items: T[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = parse(bodyOrThrow(await request(pageToken)));
    items.push(...page.items);
    if (page.nextPageToken === null) return items;
    pageToken = page.nextPageToken;
  }
  // Half a list would look complete: better to say it failed.
  throw new GoogleError('failed');
}

export function createGoogleTasks(plugin: GoogleTasksPlugin): GoogleTasks {
  const attempt = async <T>(action: () => Promise<T>): Promise<T> => {
    try {
      return await action();
    } catch (e) {
      throw toGoogleError(e);
    }
  };
  return {
    connect: () => attempt(() => plugin.connect()),
    disconnect: () => attempt(() => plugin.disconnect()),
    read: () =>
      attempt(async () => {
        const listIds = await readAllPages((pageToken) => plugin.taskLists(pageToken ? { pageToken } : {}), parseTaskListsPage);
        const tasks: Task[] = [];
        for (const listId of listIds) {
          tasks.push(...(await readAllPages((pageToken) => plugin.tasks(pageToken ? { listId, pageToken } : { listId }), parseTasksPage)));
        }
        return tasks;
      }),
  };
}

/** Reads from Google and stores. On failure, the previous copy stays and the error goes back to the screen. */
export async function refreshTasks(
  storage: AppStorage,
  google: GoogleTasks,
  now: () => Date = () => new Date(),
): Promise<GoogleError | null> {
  if (storage.tasks() === null) return null;
  try {
    const tasks = await google.read();
    // Unlinked while reading: do not bring the deleted copy back.
    if (storage.tasks() !== null) storage.saveTasks({ readAt: now().toISOString(), tasks, needsReconnect: false });
    return null;
  } catch (e) {
    const error = toGoogleError(e);
    const stored = storage.tasks();
    if (error.reason === 'reconnect' && stored) storage.saveTasks({ ...stored, needsReconnect: true });
    return error;
  }
}

/** On the device, the plugin; in the browser, the sample account. */
export function deviceGoogleTasks(day: () => string): GoogleTasks {
  return Capacitor.isNativePlatform() ? createGoogleTasks(registerPlugin<GoogleTasksPlugin>('GoogleTasks')) : sampleGoogleTasks(day);
}

export function sampleGoogleTasks(day: () => string): GoogleTasks {
  return {
    connect: async () => {},
    disconnect: async () => ({ revoked: true }),
    read: async () => [
      { id: 's-1', title: 'Pagar a conta de luz', due: addDays(day(), -1) },
      { id: 's-2', title: 'Comprar pão', due: day() },
      { id: 's-3', title: 'Renovar a CNH', due: addDays(day(), 5) },
      { id: 's-4', title: 'Escolher um livro', due: null },
    ],
  };
}
