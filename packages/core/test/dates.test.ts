import { describe, expect, it } from 'vitest';
import { addDays, dayInTimeZone, isValidDate, isValidTime, shortDay, timeInTimeZone } from '../src/dates.ts';

describe('dayInTimeZone', () => {
  it('uses the day in São Paulo, not in UTC', () => {
    // 02:30 UTC on Dec 9 is still 23:30 on Dec 8 in São Paulo.
    expect(dayInTimeZone(new Date('2026-12-09T02:30:00Z'))).toBe('2026-12-08');
    expect(dayInTimeZone(new Date('2026-12-09T03:00:00Z'))).toBe('2026-12-09');
  });

  it('accepts another time zone', () => {
    expect(dayInTimeZone(new Date('2026-12-09T02:30:00Z'), 'UTC')).toBe('2026-12-09');
  });
});

describe('addDays', () => {
  it('crosses months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('rejects an invalid date', () => {
    expect(() => addDays('tomorrow', 1)).toThrow(/Invalid date/);
  });
});

describe('shortDay', () => {
  it('formats with the weekday', () => {
    expect(shortDay('2026-12-08')).toBe('ter 08/12');
    expect(shortDay('2027-01-01')).toBe('sex 01/01');
  });
});

describe('timeInTimeZone', () => {
  it('converts to local time', () => {
    // 10:00 UTC = 07:00 in São Paulo (UTC-3, no daylight saving).
    expect(timeInTimeZone(new Date('2026-12-08T10:00:00Z'))).toBe('07:00');
    expect(timeInTimeZone(new Date('2026-12-09T03:05:00Z'))).toBe('00:05');
    expect(timeInTimeZone(new Date('2026-12-08T10:00:00Z'), 'Europe/Lisbon')).toBe('10:00');
  });
});

describe('isValidDate and isValidTime', () => {
  it('only accept what exists', () => {
    expect(['2026-12-09', '2028-02-29'].every(isValidDate)).toBe(true);
    expect(['2026-02-30', '2026-13-01', '9/12/2026', ''].some(isValidDate)).toBe(false);
    expect(['00:00', '23:59'].every(isValidTime)).toBe(true);
    expect(['24:00', '7:00', '12:60'].some(isValidTime)).toBe(false);
  });
});
