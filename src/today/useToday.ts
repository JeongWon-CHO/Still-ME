import { useJournalDiscard } from '../journal/useJournalDiscard';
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
import {
  initialEdit,
  keepLocalEdit,
  hasActiveEdit,
  type EditorState,
} from '../journal/journalEditor';
import { useJournalEditor } from '../journal/useJournalEditor';
import { saveJournalEdit } from '../journal/saveJournalEdit';
import { useJournalEntry } from '../journal/useJournalEntry';
import { useTodayDate } from '../useTodayDate';

export const cycles = { week: '주', month: '월', year: '연' };
export type LoadStatus = 'loading' | 'ready' | 'error';
const PAGE_SIZE = 20;

type TodayJournal = EditorState & {
  entry: EntryWithPhotos | null;
  message?: string;
};

export function useToday() {
  const { loadEntry, loadPastEntries, saveEntry, deleteEntry } =
    useJournalEntry();

  const isFocused = useIsFocused();
  const today = useTodayDate();
  const [journal, editor] = useJournalEditor<TodayJournal>({
    date: today,
    entry: null,
  });
  const discard = useJournalDiscard(editor.read);
  const { set: setJournal } = editor;
  const { date, entry, content, message = '' } = journal;
  const editPhotos = content?.photos ?? emptyPhotos;
  const targetDate = hasActiveEdit(journal) ? date : today;
  const body = content?.body ?? entry?.body ?? '';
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
      const before = editor.read();
      const version = writeVersion.current;
      try {
        const db = await getDatabase();
        const [entry, preference] = await Promise.all([
          loadEntry(key).catch(() => undefined),
          db.getFirstAsync<{ value: Cycle }>(
            "SELECT value FROM settings WHERE key = 'cycle'",
          ),
        ]);
        if (!active) return;
        setJournal((current) => {
          if (version !== writeVersion.current) return current;
          if (keepLocalEdit(before, current)) {
            if (current.date !== key) return current;
            return {
              ...current,
              entry: entry === undefined ? current.entry : entry,
            };
          }
          return {
            date: key,
            entry: entry ?? null,
            message:
              entry === undefined
                ? '일기를 불러오지 못했어요. 저장하기 전에는 앱을 종료하지 마세요.'
                : undefined,
          };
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
  }, [targetDate, isFocused, retry, loadEntry, setJournal, editor]);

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
    await writeEntry();
  }

  function edit() {
    if (!entry || writing.current) return;
    setJournal((current) =>
      current.date === date && current.entry?.updatedAt === entry.updatedAt
        ? { ...current, content: initialEdit(entry) }
        : current,
    );
  }

  async function writeEntry(replaceChangedEntry = false) {
    if (
      writing.current ||
      editor.read().date !== date ||
      editor.read().content !== content
    )
      return false;
    writing.current = true;
    setBusy(true);
    try {
      const complete = editor.trackSave(content);
      const result = await saveJournalEdit({
        date,
        saveEntry,
        content: content ?? initialEdit(entry ?? undefined),
        loadLatest: replaceChangedEntry ? loadEntry : undefined,
      });
      if (result.status === 'empty') {
        const message = '일기 내용을 입력해 주세요.';
        setJournal((current) =>
          current.date === date ? { ...current, message } : current,
        );
        return false;
      }
      if (result.status === 'error') throw result.error;
      if (result.status === 'conflict') {
        setJournal((current) =>
          current.date === date
            ? {
                ...current,
                message:
                  '저장된 일기가 바뀌었어요. 작성 중인 내용은 아직 저장되지 않았어요.',
              }
            : current,
        );
        Alert.alert(
          '저장된 일기가 바뀌었어요',
          '현재 작성한 내용과 사진으로 바꿀까요?',
          [
            { text: '계속 작성', style: 'cancel' },
            {
              text: '덮어쓰기',
              onPress: () => void writeEntry(true),
            },
          ],
        );
        return false;
      }
      const savedEntry = result.entry;
      writeVersion.current += 1;
      const outcome = complete(savedEntry.updatedAt);
      if (outcome === 'unchanged') {
        setJournal({ date, entry: savedEntry });
      } else if (outcome === 'continued')
        setJournal({ ...editor.read(), entry: savedEntry });
      return true;
    } catch {
      setJournal((current) =>
        current.date === date
          ? {
              ...current,
              message: '저장하지 못했어요. 다시 시도해 주세요.',
            }
          : current,
      );
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  async function remove(target: Pick<Entry, 'date' | 'updatedAt'>) {
    if (writing.current || target.date !== date) return 'failed';
    writing.current = true;
    setBusy(true);
    try {
      const result = await deleteEntry(target);
      if (result === 'conflict') {
        retryToday();
      } else {
        writeVersion.current += 1;
        setJournal((current) =>
          current.date === date ? { date, entry: null } : current,
        );
      }
      return result;
    } catch {
      return 'failed';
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

  function changeContent(patch: { body: string } | { photos: EntryPhoto[] }) {
    const current = editor.read();
    if (current.date !== date || (!current.content && current.entry)) return;
    if (current.message) setJournal({ ...current, message: undefined });
    editor.change(date, patch, initialEdit());
  }

  function cancelEdit() {
    if (writing.current) return;
    discard.request(entry, () => {
      writeVersion.current++;
      setJournal((current) => ({ date: current.date, entry: current.entry }));
    });
  }

  return {
    date,
    cycle,
    selectCycle,
    status,
    retryToday,
    entry,
    body,
    changeBody: (body: string) => changeContent({ body }),
    editPhotos,
    changePhotos: (photos: EntryPhoto[]) => changeContent({ photos }),
    editing: entry !== null && content !== undefined,
    canCancel: content !== undefined,
    discardDialog: discard.dialog,
    edit,
    cancelEdit,
    busy,
    message,
    save,
    remove,
    pastStatus,
    retryPast,
    past,
    applySavedPastEntry,
    limit,
    loadMore,
  };
}
