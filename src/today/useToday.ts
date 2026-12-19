import { useIsFocused } from 'expo-router';
import { useJournalEntry } from '../journal/useJournalEntry';
import { useTodayDate } from '../useTodayDate';
import { readCycle, usePastEntries } from './usePastEntries';
import { useTodayEntry } from './useTodayEntry';

export { cycles } from './usePastEntries';
export type LoadStatus = 'loading' | 'ready' | 'error';

export function useToday() {
  const journal = useJournalEntry();
  const isFocused = useIsFocused();
  const today = useTodayDate();
  const { refresh, ...history } = usePastEntries(journal.loadPastEntries);
  const entry = useTodayEntry(today, isFocused, journal, readCycle, refresh);

  return { ...entry, ...history };
}
