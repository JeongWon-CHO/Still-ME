import { useIsFocused } from 'expo-router';
import { useJournalEntry } from '../journal/useJournalEntry';
import { useTodayDate } from '../useTodayDate';
import { usePastEntries } from './usePastEntries';
import { useTodayEntry } from './useTodayEntry';

export { cycles } from './usePastEntries';
export type LoadStatus = 'loading' | 'ready' | 'error';

export function useToday() {
  const journal = useJournalEntry();
  const isFocused = useIsFocused();
  const today = useTodayDate();
  const { targetDate, ...entry } = useTodayEntry(today, isFocused, journal);
  const history = usePastEntries(targetDate, isFocused, journal);

  return { ...entry, ...history };
}
