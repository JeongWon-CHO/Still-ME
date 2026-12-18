import { expect, test } from 'vitest';
import {
  dayKey,
  fromKey,
  offsetDay,
  reviewEnd,
  reviewPeriod,
} from '../../src/dates';

test.each([
  ['2024-02-28', '2024-02-29'],
  ['2024-02-29', '2024-03-01'],
  ['2025-02-28', '2025-03-01'],
  ['2026-12-31', '2027-01-01'],
])('local day after %s is %s', (key, next) => {
  expect(dayKey(offsetDay(fromKey(key), 1))).toBe(next);
});

test('review ranges use exclusive boundaries across years', () => {
  expect(reviewEnd('2026-12-01', 'month')).toBe('2027-01-01');
  expect(reviewPeriod(fromKey('2027-01-01'), 'year')).toEqual({
    start: '2026-01-01',
    end: '2027-01-01',
    available: true,
  });
  expect(reviewEnd('2026-12-28', 'week')).toBe('2027-01-04');
});
