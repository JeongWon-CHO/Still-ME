import { expect, test, vi } from 'vitest';
import { fetchPastJournalEntries } from '../../src/journal/journalApi';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../src/auth/supabase', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  return {
    supabase: createClient('http://localhost:54321', 'test', {
      db: { schema: 'dev' },
      global: { fetch: request },
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
});

test('RPC uses the active schema, fixed anchor and exclusive cursor and maps photo metadata', async () => {
  const row = {
    date: '2016-02-29',
    body: 'leap',
    updatedAt: 'v1',
    photos: [{ id: 'a', width: 600, height: 400 }],
  };
  request.mockResolvedValueOnce(Response.json([row]));
  const signal = new AbortController().signal;
  const entries = await fetchPastJournalEntries(
    '2024-02-29',
    'year',
    21,
    signal,
    '2020-02-29',
  );
  const [url, options] = request.mock.lastCall;
  expect(new URL(url).pathname).toBe('/rest/v1/rpc/past_journal_entries');
  expect(new Headers(options.headers).get('content-profile')).toBe('dev');
  expect(JSON.parse(options.body)).toEqual({
    p_date: '2024-02-29',
    p_cycle: 'year',
    p_before: '2020-02-29',
    p_limit: 21,
  });
  expect(entries).toEqual([
    {
      date: row.date,
      body: 'leap',
      updatedAt: 'v1',
      photoCount: 1,
      photoRatio: 1.5,
    },
  ]);
});

test('expanded refresh beyond the RPC cap continues after the last returned row', async () => {
  const rows = Array.from({ length: 101 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 11, 11 - 7 * i)).toISOString().slice(0, 10),
    body: 'weekly',
    updatedAt: 'v1',
    photos: [],
  }));
  request
    .mockClear()
    .mockResolvedValueOnce(Response.json(rows.slice(0, 100)))
    .mockResolvedValueOnce(Response.json(rows.slice(100)));
  const result = await fetchPastJournalEntries(
    '2026-12-18',
    'week',
    101,
    new AbortController().signal,
  );
  expect(result.map((row) => row.date)).toEqual(rows.map((row) => row.date));
  expect(
    request.mock.calls.map(([, options]) => JSON.parse(options.body)),
  ).toEqual([
    { p_date: '2026-12-18', p_cycle: 'week', p_before: null, p_limit: 100 },
    {
      p_date: '2026-12-18',
      p_cycle: 'week',
      p_before: rows[99].date,
      p_limit: 1,
    },
  ]);
});
