import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import type { Cycle } from '../dates';
import type { useJournalEntry } from '../journal/useJournalEntry';
import { getDatabase, setSetting, type Entry } from '../store';
import type { LoadStatus } from './useToday';

export const cycles = { week: '주', month: '월', year: '연' };
const PAGE_SIZE = 20;

async function readCycle() {
  const db = await getDatabase();
  const preference = await db.getFirstAsync<{ value: Cycle }>(
    "SELECT value FROM settings WHERE key = 'cycle'",
  );
  return preference && preference.value in cycles
    ? preference.value
    : undefined;
}

export function usePastEntries(
  targetDate: string,
  isFocused: boolean,
  { loadPastEntries, clearPastEntries }: ReturnType<typeof useJournalEntry>,
) {
  const [past, setPast] = useState<Entry[]>([]);
  const [pastStatus, setPastStatus] = useState<LoadStatus>('loading');
  // A retry repeats this exact request. Refocusing or saving re-reads the
  // visible range from the top so earlier edits and deletions are reflected.
  const [page, setPage] = useState<{
    date?: string;
    cycle: Cycle;
    limit: number;
    prefix?: Entry[];
  }>({ cycle: 'week', limit: PAGE_SIZE });
  const { date, cycle, limit } = page;

  // Only the current request can publish rows or advance its cursor.
  // Invalidate synchronously so queued presses cannot reuse an old page.
  const activePage = useRef<typeof page | null>(null);
  const selectionVersion = useRef(0);
  useEffect(() => {
    if (!isFocused) return;
    let active = true;
    const version = selectionVersion.current;
    async function refresh() {
      const preference = await readCycle().catch(() => undefined);
      if (!active) return;
      const restored =
        version === selectionVersion.current ? preference : undefined;
      setPage((current) => ({
        date: targetDate,
        cycle: restored ?? current.cycle,
        limit:
          current.date !== targetDate ||
          (restored && restored !== current.cycle)
            ? PAGE_SIZE
            : current.limit,
      }));
      setPastStatus('loading');
    }
    void refresh();
    return () => {
      active = false;
      activePage.current = null;
      setPastStatus('loading');
      clearPastEntries();
    };
  }, [targetDate, isFocused, clearPastEntries]);

  useEffect(() => {
    if (date !== targetDate) return;
    activePage.current = page;
    const { prefix, limit } = page;
    const request = prefix
      ? loadPastEntries(
          date,
          cycle,
          PAGE_SIZE + 1,
          prefix[prefix.length - 1].date,
        )
      : loadPastEntries(date, cycle, limit + 1);
    request.then(
      (rows) => {
        if (activePage.current === page) {
          setPast(prefix ? [...prefix, ...rows] : rows);
          setPastStatus('ready');
        }
      },
      () => {
        if (activePage.current === page) setPastStatus('error');
      },
    );
    return () => {
      activePage.current = null;
    };
  }, [date, targetDate, cycle, page, loadPastEntries]);

  async function selectCycle(value: Cycle) {
    if (value === cycle && limit === PAGE_SIZE) return;
    setPastStatus('loading');
    setPage({ date, cycle: value, limit: PAGE_SIZE });
    if (value === cycle) return;
    selectionVersion.current++;
    try {
      await setSetting('cycle', value);
    } catch {
      Alert.alert('보기 설정을 저장하지 못했어요.');
    }
  }

  function retryPast() {
    setPastStatus('loading');
    setPage((request) => ({ ...request }));
  }

  function loadMore() {
    if (
      activePage.current !== page ||
      status !== 'ready' ||
      past.length <= limit
    )
      return;
    activePage.current = null;
    setPastStatus('loading');
    setPage({
      date,
      cycle,
      limit: limit + PAGE_SIZE,
      prefix: past.slice(0, limit),
    });
  }

  function applySavedPastEntry(entry: Entry) {
    activePage.current = null;
    clearPastEntries();
    // Show the edit immediately, but withhold the lookahead until refreshed.
    setPast((rows) =>
      rows
        .slice(0, limit)
        .map((row) => (row.date === entry.date ? entry : row)),
    );
    setPage((current) => ({ ...current, prefix: undefined }));
  }

  // Settings and rows may both finish after the detail has changed days.
  const status: LoadStatus = date === targetDate ? pastStatus : 'loading';
  return {
    cycle,
    selectCycle,
    pastStatus: status,
    retryPast,
    past: status === 'ready' ? past : [],
    applySavedPastEntry,
    limit,
    loadMore,
  };
}
