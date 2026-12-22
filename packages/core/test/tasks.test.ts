import { describe, expect, it } from 'vitest';
import { groupTasksByDate, parseStoredTasks, parseTaskListsPage, parseTasksPage } from '../src/index.ts';

const body = (x: unknown) => JSON.stringify(x);

describe('Google responses', () => {
  it('lists: the ids and the next page', () => {
    expect(parseTaskListsPage(body({ items: [{ id: 'a', title: 'My tasks' }, { title: 'no id' }], nextPageToken: 'p2' }))).toEqual({
      items: ['a'],
      nextPageToken: 'p2',
    });
  });

  it('an empty list comes without "items"', () => {
    expect(parseTasksPage(body({ kind: 'tasks#tasks' }))).toEqual({ items: [], nextPageToken: null });
  });

  it('the day is the one written, with no time zone conversion (Dec 22 in UTC would be Dec 21 in São Paulo)', () => {
    const { items } = parseTasksPage(
      body({ items: [{ id: '1', title: ' Pagar luz ', status: 'needsAction', due: '2026-12-22T00:00:00.000Z' }] }),
    );
    expect(items).toEqual([{ id: '1', title: 'Pagar luz', due: '2026-12-22' }]);
  });

  it('no date, no title; completed and deleted tasks are left out', () => {
    const items = [
      { id: '1', title: '', status: 'needsAction' },
      { id: '2', title: 'Done', status: 'completed' },
      { id: '3', title: 'Deleted', status: 'needsAction', deleted: true },
      { id: '4', title: 'Odd date', due: 'tomorrow' },
    ];
    expect(parseTasksPage(body({ items })).items).toEqual([
      { id: '1', title: '(sem título)', due: null },
      { id: '4', title: 'Odd date', due: null },
    ]);
  });

  it('a response that is not JSON throws', () => {
    expect(() => parseTasksPage('<html>')).toThrow();
  });
});

describe('parseStoredTasks', () => {
  it('drops whatever is corrupted', () => {
    expect(parseStoredTasks('x')).toEqual([]);
    expect(parseStoredTasks([{ id: '1', title: 'A', due: '2026-02-30' }, null, { id: 2 }])).toEqual([{ id: '1', title: 'A', due: null }]);
  });
});

describe('groupTasksByDate', () => {
  it('overdue, today, upcoming and undated, oldest to newest', () => {
    const t = (id: string, due: string | null) => ({ id, title: id, due });
    const r = groupTasksByDate(
      [t('e', '2027-01-02'), t('d', '2026-12-10'), t('n', null), t('h', '2026-12-09'), t('b', '2026-12-08'), t('a', '2026-11-30')],
      '2026-12-09',
    );
    expect(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.map((x: { id: string }) => x.id)]))).toEqual({
      overdue: ['a', 'b'],
      today: ['h'],
      upcoming: ['d', 'e'],
      undated: ['n'],
    });
  });
});
