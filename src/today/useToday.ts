import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import type { Cycle } from '../dates';
import { emptyPhotos, type EntryPhoto } from '../journal/entryPhotos';
import {
  getDatabase,
  setSetting,
  type Entry,
  type EntryWithPhotos,
} from '../store';
import { useJournalEntry } from '../journal/useJournalEntry';
import { useTodayDate } from '../useTodayDate';

export const cycles = { week: '주', month: '월', year: '연' };
export type LoadStatus = 'loading' | 'ready' | 'error';
const PAGE_SIZE = 20;

type TodayJournal = {
  date: string;
  entry: EntryWithPhotos | null;
  draft?: string;
  draftPhotos?: EntryPhoto[];
  message?: string;
};

function hasDraft({ entry, draft, draftPhotos }: TodayJournal) {
  return (
    (draft !== undefined && (entry !== null || !!draft.trim())) ||
    !!draftPhotos?.length
  );
}

export function useToday() {
  const { loadEntry, loadPastEntries, saveEntry, deleteEntry } =
    useJournalEntry();
  const isFocused = useIsFocused();
  const today = useTodayDate();
  const [journal, setJournal] = useState<TodayJournal>({
    date: today,
    entry: null,
  });
  const {
    date,
    entry,
    draft,
    draftPhotos = emptyPhotos,
    message = '',
  } = journal;
  const targetDate = hasDraft(journal) ? date : today;
  const body = draft ?? entry?.body ?? '';
  const [past, setPast] = useState<Entry[]>([]);
  const [pastStatus, setPastStatus] = useState<LoadStatus>('loading');
  const [historyVersion, setHistoryVersion] = useState(0);
  const [cycle, setCycle] = useState<Cycle>('week');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const writeVersion = useRef(0);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!isFocused) return;
    let active = true;
    async function load() {
      const key = targetDate;
      const version = writeVersion.current;
      try {
        const db = await getDatabase();
        const [entry, preference] = await Promise.all([
          loadEntry(key),
          db.getFirstAsync<{ value: Cycle }>(
            "SELECT value FROM settings WHERE key = 'cycle'",
          ),
        ]);
        if (!active) return;
        const stale = version !== writeVersion.current;
        setJournal((current) => {
          if (current.date !== key && hasDraft(current)) return current;
          const currentPhotos = current.entry?.photos ?? emptyPhotos;
          const photos = entry?.photos ?? emptyPhotos;
          if (
            current.date === key &&
            (stale ||
              (current.entry?.body === entry?.body &&
                currentPhotos.length === photos.length &&
                currentPhotos.every(
                  (photo, index) => photo.id === photos[index].id,
                )))
          ) {
            return current;
          }
          return current.date === key && hasDraft(current)
            ? { ...current, entry }
            : { date: key, entry };
        });
        setPastStatus('loading');
        setHistoryVersion((version) => version + 1);
        if (preference && preference.value in cycles)
          setCycle(preference.value);
        setStatus('ready');
      } catch {
        if (active) setStatus('error');
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [targetDate, isFocused, retry, loadEntry]);

  useEffect(() => {
    if (historyVersion === 0) return;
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
  }, [date, cycle, limit, historyVersion, loadPastEntries]);

  async function save() {
    if (writing.current) return;
    const text = body.trim();
    if (!text) {
      setJournal((current) => ({
        ...current,
        message: '일기 내용을 입력해 주세요.',
      }));
      return;
    }
    await writeEntry({ date, body: text, photos: draftPhotos });
  }

  function edit() {
    if (!entry || writing.current) return;
    setJournal((current) =>
      current.entry === entry
        ? { ...current, draft: entry.body, draftPhotos: entry.photos }
        : current,
    );
  }

  async function writeEntry(next: EntryWithPhotos | null) {
    if (writing.current) return false;
    writing.current = true;
    setBusy(true);
    try {
      if (next) {
        const saved = await saveEntry(date, next.body, {
          photos: next.photos,
          onlyIfMissing: !entry,
        });
        if (!saved) {
          setJournal((current) =>
            current.date === date
              ? { ...current, message: '이 날짜에 먼저 저장된 일기가 있어요.' }
              : current,
          );
          setRetry((count) => count + 1);
          return false;
        }
      } else {
        await deleteEntry(date);
      }
      writeVersion.current += 1;
      setJournal((current) =>
        current.date === date ? { date, entry: next } : current,
      );
      return true;
    } catch {
      if (next) {
        setJournal((current) =>
          current.date === date
            ? {
                ...current,
                message: '저장하지 못했어요. 다시 시도해 주세요.',
              }
            : current,
        );
      }
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  async function selectCycle(value: Cycle) {
    if (value === cycle && limit === PAGE_SIZE) return;
    setPastStatus('loading');
    setLimit(PAGE_SIZE);
    if (value === cycle) return;
    setCycle(value);
    try {
      await setSetting('cycle', value);
    } catch {
      Alert.alert('보기 설정을 저장하지 못했어요.');
    }
  }

  function retryToday() {
    setStatus('loading');
    setRetry((count) => count + 1);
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
    setPast((rows) =>
      rows.map((row) => (row.date === entry.date ? entry : row)),
    );
    setHistoryVersion((version) => version + 1);
  }

  function changeBody(draft: string) {
    setJournal((current) => ({ ...current, draft, message: undefined }));
  }

  function changePhotos(photos: EntryPhoto[]) {
    setJournal((current) =>
      current.date === date ? { ...current, draftPhotos: photos } : current,
    );
  }

  function cancelEdit() {
    setJournal((current) => ({ date: current.date, entry: current.entry }));
  }

  return {
    date,
    cycle,
    selectCycle,
    status,
    retryToday,
    entry,
    body,
    changeBody,
    draftPhotos,
    changePhotos,
    editing: entry !== null && hasDraft(journal),
    edit,
    cancelEdit,
    busy,
    message,
    save,
    remove: () => writeEntry(null),
    pastStatus,
    retryPast,
    past,
    applySavedPastEntry,
    limit,
    loadMore,
  };
}
