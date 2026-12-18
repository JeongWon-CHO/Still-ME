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
  initialDraft,
  keepLocalDraft,
  restoreDraft,
  hasDraft,
  hasJournalChanges,
  type EditorState,
} from '../journal/journalEditor';
import { useJournalEditor } from '../journal/useJournalEditor';
import { draftFailureMessage } from '../journal/journalSaveAlerts';
import { saveJournalDraft } from '../journal/saveJournalDraft';
import { useJournalDraft } from '../journal/useJournalDraft';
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
  const drafts = useJournalDraft();
  const [draftDate, setDraftDate] = useState<string>();
  const [draftDates, setDraftDates] = useState<string[]>([]);
  const isFocused = useIsFocused();
  const today = useTodayDate();
  const [journal, editor] = useJournalEditor<TodayJournal>(drafts.change, {
    date: today,
    entry: null,
  });
  const discard = useJournalDiscard(editor.read, drafts.complete);
  const { set: setJournal } = editor;
  const { date, entry, draft, message = '' } = journal;
  const draftPhotos = draft?.photos ?? emptyPhotos;
  const targetDate = hasDraft(journal) ? date : (draftDate ?? today);
  const body = draft?.body ?? entry?.body ?? '';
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
        const [entry, preference, stored, dates] = await Promise.all([
          loadEntry(key).catch(() => undefined),
          db.getFirstAsync<{ value: Cycle }>(
            "SELECT value FROM settings WHERE key = 'cycle'",
          ),
          drafts.load(key),
          drafts.dates(),
        ]);
        if (!active) return;
        if (version === writeVersion.current)
          setDraftDates(dates.map((row) => row.date));
        setJournal((current) => {
          if (version !== writeVersion.current) return current;
          if (keepLocalDraft(before, current)) {
            if (current.date !== key) return current;
            return {
              ...current,
              entry: entry === undefined ? current.entry : entry,
            };
          }
          if (stored) {
            return {
              date: key,
              entry: entry ?? null,
              draft: stored,
              message: '기기에 저장된 초안을 불러왔어요.',
            };
          }
          return {
            date: key,
            entry: entry ?? null,
            message:
              entry === undefined
                ? '일기를 불러오지 못했어요. 초안은 기기에 저장할 수 있어요.'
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
  }, [targetDate, isFocused, retry, loadEntry, drafts, setJournal, editor]);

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

  async function edit() {
    if (!entry || writing.current) return;
    writing.current = true;
    setBusy(true);
    try {
      const restored = await restoreDraft(drafts.load, entry, entry.photos);
      setJournal((current) =>
        current.date !== date || current.entry?.updatedAt !== entry.updatedAt
          ? current
          : {
              ...current,
              draft: restored,
            },
      );
    } catch {
      Alert.alert('기기 초안을 불러오지 못했어요.');
    } finally {
      setBusy(false);
      writing.current = false;
    }
  }

  async function writeEntry(replaceChangedEntry = false) {
    if (
      writing.current ||
      editor.read().date !== date ||
      editor.read().draft !== draft
    )
      return false;
    writing.current = true;
    setBusy(true);
    try {
      const complete = editor.trackSave(draft);
      const result = await saveJournalDraft({
        date,
        drafts,
        saveEntry,
        draft: draft ?? initialDraft(entry ?? undefined),
        loadLatest: replaceChangedEntry ? loadEntry : undefined,
      });
      if (
        result.status === 'empty' ||
        (result.status === 'error' && result.stage === 'draft')
      ) {
        const message =
          result.status === 'empty'
            ? '일기 내용을 입력해 주세요.'
            : draftFailureMessage;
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
                message: '저장된 일기가 바뀌었어요. 초안은 기기에 남아 있어요.',
              }
            : current,
        );
        Alert.alert(
          '저장된 일기가 바뀌었어요',
          '이 초안의 본문과 사진으로 저장된 일기를 바꿀까요?',
          [
            { text: '초안 유지', style: 'cancel' },
            {
              text: '이 초안으로 저장',
              onPress: () => void writeEntry(true),
            },
          ],
        );
        return false;
      }
      const savedEntry = result.entry;
      writeVersion.current += 1;
      try {
        if (await result.cleanup) {
          const dates = await drafts.dates();
          setDraftDates(dates.map((row) => row.date));
        } else Alert.alert('기기 초안을 정리하지 못했어요.');
      } catch {
        Alert.alert('기기 초안을 정리하지 못했어요.');
      }
      const outcome = complete(savedEntry.updatedAt);
      if (outcome === 'unchanged') {
        setDraftDate(undefined);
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
        setDraftDate(undefined);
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

  function changeDraft(patch: { body: string } | { photos: EntryPhoto[] }) {
    const current = editor.read();
    if (current.date !== date || (!current.draft && current.entry)) return;
    if (current.message) setJournal({ ...current, message: undefined });
    editor.change(date, patch, initialDraft());
  }

  function leaveDraft() {
    setDraftDate(undefined);
    setJournal((current) => ({ date: current.date, entry: current.entry }));
    void drafts.flush(date).then(
      () =>
        drafts
          .dates()
          .then((dates) => setDraftDates(dates.map((row) => row.date)))
          .catch(() => Alert.alert('초안 목록을 불러오지 못했어요.')),
      () => Alert.alert(draftFailureMessage),
    );
  }

  function openDraft(nextDate: string) {
    if (writing.current) return;
    leaveDraft();
    setStatus('loading');
    setDraftDate(nextDate);
    setRetry((count) => count + 1);
  }

  function cancelEdit() {
    if (writing.current) return;
    discard.request(entry, () => {
      writeVersion.current++;
      setDraftDates((dates) => dates.filter((item) => item !== date));
      setDraftDate(undefined);
      setJournal((current) => ({ date: current.date, entry: current.entry }));
      void drafts.dates().then(
        (dates) => setDraftDates(dates.map((row) => row.date)),
        () => Alert.alert('초안 목록을 불러오지 못했어요.'),
      );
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
    changeBody: (body: string) => changeDraft({ body }),
    draftPhotos,
    changePhotos: (photos: EntryPhoto[]) => changeDraft({ photos }),
    editing: entry !== null && draft !== undefined,
    isDraftOpen: !!draft && (!entry || hasJournalChanges(draft, entry)),
    draftDates,
    openDraft,
    discardDialog: discard.dialog,
    edit,
    cancelEdit,
    busy: busy || discard.busy,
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
