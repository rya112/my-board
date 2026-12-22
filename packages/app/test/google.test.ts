import { describe, expect, it, vi } from 'vitest';
import { createGoogleTasks, GoogleError, type GoogleResponse, type GoogleTasksPlugin, MAX_PAGES, refreshTasks } from '../src/google.ts';
import { createStorage } from '../src/storage.ts';
import { memoryStore } from './helpers.ts';

const ok = (x: unknown): GoogleResponse => ({ status: 200, body: JSON.stringify(x) });

function fakePlugin(overrides: Partial<GoogleTasksPlugin> = {}): GoogleTasksPlugin {
  return {
    connect: async () => {},
    disconnect: async () => ({ revoked: true }),
    taskLists: async () => ok({ items: [{ id: 'L1' }] }),
    tasks: async () => ok({ items: [{ id: 't1', title: 'A' }] }),
    ...overrides,
  };
}
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => 'did not fail',
    (e: unknown) => (e instanceof GoogleError ? e.reason : e),
  );

describe('read', () => {
  it('combines all lists and all pages', async () => {
    const tasks = vi.fn(async ({ listId, pageToken }: { listId: string; pageToken?: string }) =>
      listId === 'L1' && !pageToken
        ? ok({ items: [{ id: 'a', title: 'A' }], nextPageToken: 'p2' })
        : ok({ items: [{ id: `${listId}-${pageToken ?? '1'}`, title: 'x' }] }),
    );
    const taskLists = async ({ pageToken }: { pageToken?: string }) =>
      pageToken ? ok({ items: [{ id: 'L2' }] }) : ok({ items: [{ id: 'L1' }], nextPageToken: 'q' });
    const read = await createGoogleTasks(fakePlugin({ taskLists, tasks })).read();
    expect(read.map((t) => t.id)).toEqual(['a', 'L1-p2', 'L2-1']);
    expect(tasks.mock.calls.map(([o]) => o)).toEqual([{ listId: 'L1' }, { listId: 'L1', pageToken: 'p2' }, { listId: 'L2' }]);
  });

  it('tells the reason for the failure, from the status or from the plugin code', async () => {
    const withStatus = (status: number, body = '') =>
      reasonOf(createGoogleTasks(fakePlugin({ tasks: async () => ({ status, body }) })).read());
    expect(await withStatus(0)).toBe('offline');
    expect(await withStatus(401)).toBe('reconnect');
    expect(await withStatus(403, '{"error":{"status":"PERMISSION_DENIED"}}')).toBe('api-disabled');
    expect(await withStatus(403, '{"reason":"rateLimitExceeded"}')).toBe('failed');
    expect(await withStatus(500)).toBe('failed');
    const rejecting = (code?: string) =>
      reasonOf(createGoogleTasks(fakePlugin({ taskLists: () => Promise.reject(Object.assign(new Error('x'), { code })) })).read());
    expect(await rejecting('CANCELLED')).toBe('cancelled');
    expect(await rejecting('RECONNECT')).toBe('reconnect');
    expect(await rejecting('OFFLINE')).toBe('offline');
    expect(await rejecting('NOT_REGISTERED')).toBe('not-registered');
    expect(await rejecting()).toBe('failed');
  });

  it('endless pagination: fails instead of showing half of it', async () => {
    const tasks = vi.fn(async () => ok({ items: [], nextPageToken: 'always' }));
    expect(await reasonOf(createGoogleTasks(fakePlugin({ tasks })).read())).toBe('failed');
    expect(tasks).toHaveBeenCalledTimes(MAX_PAGES);
  });
});

describe('refreshTasks', () => {
  const now = () => new Date('2026-12-22T10:00:00Z');
  const previous = { readAt: '2026-12-21T10:00:00.000Z', tasks: [{ id: 'v', title: 'Old', due: null }], needsReconnect: false };

  it('without Google linked, makes no call', async () => {
    const taskLists = vi.fn();
    expect(await refreshTasks(createStorage(memoryStore()), createGoogleTasks(fakePlugin({ taskLists })))).toBeNull();
    expect(taskLists).not.toHaveBeenCalled();
  });

  it('stores the new read', async () => {
    const storage = createStorage(memoryStore());
    storage.saveTasks({ ...previous, needsReconnect: true });
    expect(await refreshTasks(storage, createGoogleTasks(fakePlugin()), now)).toBeNull();
    expect(storage.tasks()).toEqual({
      readAt: now().toISOString(),
      tasks: [{ id: 't1', title: 'A', due: null }],
      needsReconnect: false,
    });
  });

  it('offline: the previous copy stays', async () => {
    const storage = createStorage(memoryStore());
    storage.saveTasks(previous);
    const error = await refreshTasks(storage, createGoogleTasks(fakePlugin({ taskLists: async () => ({ status: 0, body: '' }) })));
    expect(error?.reason).toBe('offline');
    expect(storage.tasks()).toEqual(previous);
  });

  it('access removed: the copy stays and the screen asks to link again', async () => {
    const storage = createStorage(memoryStore());
    storage.saveTasks(previous);
    await refreshTasks(storage, createGoogleTasks(fakePlugin({ taskLists: async () => ({ status: 401, body: '' }) })));
    expect(storage.tasks()).toEqual({ ...previous, needsReconnect: true });
  });

  it('unlinking in the middle of a read does not bring the copy back', async () => {
    const storage = createStorage(memoryStore());
    storage.saveTasks(previous);
    const tasks = async () => {
      storage.clearTasks();
      return ok({ items: [{ id: 't1', title: 'A' }] });
    };
    await refreshTasks(storage, createGoogleTasks(fakePlugin({ tasks })));
    expect(storage.tasks()).toBeNull();
  });
});
