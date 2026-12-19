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
  const [date, setDate] = useState<string>();
  const [past, setPast] = useState<Entry[]>([]);
  const [pastStatus, setPastStatus] = useState<LoadStatus>('loading');
  const [historyVersion, setHistoryVersion] = useState(0);
  const [cycle, setCycle] = useState<Cycle>('week');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const selectionVersion = useRef(0);
  useEffect(() => {
    if (!isFocused) return;
    let active = true;
    const version = selectionVersion.current;
    async function refresh() {
      const preference = await readCycle().catch(() => undefined);
      if (!active) return;
      setDate(targetDate);
      if (preference && version === selectionVersion.current)
        setCycle(preference);
      setPastStatus('loading');
      setHistoryVersion((version) => version + 1);
    }
    void refresh();
    return () => {
      active = false;
    };
  }, [targetDate, isFocused]);

  useEffect(() => {
    if (date !== targetDate) return;
    let active = true;
    loadPastEntries(date, cycle, limit + 1).then(
      (rows) => {
        if (active) {
          setPast(rows);
          setPastStatus('ready');
        }
      },
      () => {
        if (active) setPastStatus('error');
      },
    );
    return () => {
      active = false;
    };
  }, [date, targetDate, cycle, limit, historyVersion, loadPastEntries]);

  async function selectCycle(value: Cycle) {
    if (value === cycle && limit === PAGE_SIZE) return;
    setPastStatus('loading');
    setLimit(PAGE_SIZE);
    if (value === cycle) return;
    selectionVersion.current++;
    setCycle(value);
    try {
      await setSetting('cycle', value);
    } catch {
      Alert.alert('보기 설정을 저장하지 못했어요.');
    }
  }

  function retryPast() {
    setPastStatus('loading');
    setHistoryVersion((version) => version + 1);
  }

  function loadMore() {
    setPastStatus('loading');
    setLimit((count) => count + PAGE_SIZE);
  }

  function applySavedPastEntry(entry: Entry) {
    clearPastEntries();
    setPast((rows) =>
      rows.map((row) => (row.date === entry.date ? entry : row)),
    );
    setHistoryVersion((version) => version + 1);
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
