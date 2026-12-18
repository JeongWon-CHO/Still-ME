import { useJournalDiscard } from './useJournalDiscard';
import type { JournalDraft } from './draftStore';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { dayKey, fromKey } from '../dates';
import type { Entry } from '../store';
import { useTodayDate } from '../useTodayDate';
import { emptyPhotos, photoSummary, type EntryPhoto } from './entryPhotos';

import { saveJournalDraft } from './saveJournalDraft';
import { showSaveAlerts } from './journalSaveAlerts';
import { useJournalEditor } from './useJournalEditor';
import { restoreDraft, type EditorState } from './journalEditor';
import { useJournalDraft } from './useJournalDraft';
import { useJournalEntry } from './useJournalEntry';

const emptyEntries: Entry[] = [];

export function useJournal(openDate?: string) {
  const { loadEntriesInRange, loadEntryPhotos, saveEntry, deleteEntry } =
    useJournalEntry();
  const drafts = useJournalDraft();
  const [state, editor] = useJournalEditor<EditorState>(drafts.change, {
    date: '',
  });
  const discard = useJournalDiscard(editor.read, drafts.complete);
  const originalPhotos = useRef<EntryPhoto[] | undefined>(undefined);
  const editing = state.draft ? state.date : undefined;
  const today = useTodayDate();
  const [browsedMonth, setBrowsedMonth] = useState<Date>();
  const [entries, setEntries] = useState(emptyEntries);
  const [loadedMonthKey, setLoadedMonthKey] = useState<string>();
  const writeVersion = useRef(0);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [pendingDelete, setPendingDelete] = useState<Entry>();
  const [reload, setReload] = useState(0);
  const [deleteError, setDeleteError] = useState(false);
  const month =
    browsedMonth ??
    fromKey(openDate ?? editing ?? pendingDelete?.date ?? today);
  const year = month.getFullYear();
  const index = month.getMonth();
  const start = dayKey(new Date(year, index, 1));
  const end = dayKey(new Date(year, index + 1, 1));

  const monthKey = start + ':' + reload;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const version = writeVersion.current;
      setLoading(true);
      loadEntriesInRange(start, end)
        .then(
          (rows) => {
            if (active) {
              if (version === writeVersion.current) {
                setEntries((current) =>
                  current.length === rows.length &&
                  current.every(
                    (entry, index) =>
                      entry.date === rows[index].date &&
                      entry.body === rows[index].body &&
                      entry.updatedAt === rows[index].updatedAt,
                  )
                    ? current
                    : rows,
                );
                setLoadedMonthKey(monthKey);
              }
              setError(false);
            }
          },
          () => {
            if (active) setError(true);
          },
        )
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [monthKey, start, end, loadEntriesInRange]),
  );

  async function edit(entry: Entry) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    let loadingPhotos = false;
    try {
      let loaded: EntryPhoto[] | undefined;
      await editor.restore(entry.date, () =>
        restoreDraft(drafts.load, entry, async (date) => {
          loadingPhotos = true;
          loaded = await loadEntryPhotos(date);
          return loaded;
        }),
      );
      originalPhotos.current = loaded;
    } catch {
      Alert.alert(
        loadingPhotos
          ? '첨부 사진을 불러오지 못했어요. 다시 시도해 주세요.'
          : '기기 초안을 불러오지 못했어요.',
      );
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  function cancelEdit(entry: Entry) {
    if (working.current || editor.read().date !== entry.date) return;
    discard.request(
      { ...entry, photos: originalPhotos.current },
      editor.finish,
    );
  }

  const goToMonth = useCallback(
    (targetYear: number, targetIndex: number) => {
      if (working.current || (targetYear === year && targetIndex === index))
        return;
      const target = new Date(targetYear, targetIndex, 1);
      editor.finish();
      setLoading(true);
      setError(false);
      setBrowsedMonth(
        dayKey(target).slice(0, 7) === today.slice(0, 7) ? undefined : target,
      );
    },
    [year, index, today, editor],
  );
  const move = useCallback(
    (delta: number) => goToMonth(year, index + delta),
    [goToMonth, year, index],
  );

  function applySavedEntry(entry: Entry) {
    writeVersion.current += 1;
    setEntries((rows) =>
      rows.map((row) => (row.date === entry.date ? entry : row)),
    );
  }

  async function update(entry: Entry) {
    const { draft } = state;
    if (!draft || state.date !== entry.date) return;
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      const complete = editor.trackSave(draft);
      const result = await saveJournalDraft({
        date: entry.date,
        drafts,
        saveEntry,
        draft,
      });
      const updated = showSaveAlerts(result, {
        failure: '일기를 저장하지 못했어요.',
      });
      if (!updated) return;
      const { photos, ...saved } = updated;
      originalPhotos.current = photos;
      applySavedEntry({ ...entry, ...saved, ...photoSummary(photos) });
      if (complete(updated.updatedAt) === 'unchanged') editor.finish();
    } catch {
      Alert.alert('일기를 저장하지 못했어요.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function create(date: string, draft: JournalDraft) {
    if (
      working.current ||
      loadedMonthKey !== monthKey ||
      date < start ||
      date >= end ||
      date > dayKey(new Date())
    ) {
      return undefined;
    }
    working.current = true;
    setBusy(true);
    try {
      const result = await saveJournalDraft({
        date,
        drafts,
        saveEntry,
        draft,
      });
      const created = showSaveAlerts(result, {
        failure: '일기를 저장하지 못했어요. 다시 시도해 주세요.',
        conflict:
          draft.originalVersion === null
            ? '이미 이 날짜에 쓴 일기가 있어요.'
            : undefined,
      });
      if (!created) return undefined;
      writeVersion.current += 1;
      setEntries((rows) => {
        const next = rows.filter((row) => row.date !== date);
        const index = next.findIndex((row) => row.date < date);
        next.splice(index === -1 ? next.length : index, 0, {
          date,
          body: created.body,
          ...photoSummary(created.photos),
          updatedAt: created.updatedAt,
        });
        return next;
      });
      return created.updatedAt;
    } catch {
      Alert.alert('일기를 저장하지 못했어요. 다시 시도해 주세요.');
      return undefined;
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  function requestDelete(entry: Entry) {
    setDeleteError(false);
    setPendingDelete(entry);
  }

  function cancelDelete() {
    if (!busy) setPendingDelete(undefined);
  }

  async function confirmDelete() {
    if (!pendingDelete || working.current) return;
    working.current = true;
    setBusy(true);
    try {
      if ((await deleteEntry(pendingDelete)) === 'conflict') {
        setPendingDelete(undefined);
        setLoading(true);
        setReload((value) => value + 1);
        Alert.alert(
          '일기가 변경되어 삭제하지 않았어요.',
          '최신 내용을 확인해 주세요.',
        );
        return;
      }
      writeVersion.current += 1;
      setEntries((rows) =>
        rows.filter((row) => row.date !== pendingDelete.date),
      );
      setPendingDelete(undefined);
    } catch {
      setDeleteError(true);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  return {
    year,
    index,
    today,
    entries: loadedMonthKey === monthKey ? entries : emptyEntries,
    canCreate: loadedMonthKey === monthKey && !loading && !error,
    loading: loadedMonthKey !== monthKey && loading,
    error,
    editing,
    cancelEdit,
    discardDialog: discard.dialog,
    draft: state.draft?.body ?? '',
    setDraft: (body: string) => editor.change(state.date, { body }),
    draftPhotos: state.draft?.photos ?? emptyPhotos,
    setDraftPhotos: (photos: EntryPhoto[]) =>
      editor.change(state.date, { photos }),
    busy: busy || discard.busy,
    edit,
    move,
    goToMonth,
    update,
    applySavedEntry,
    create,
    pendingDelete,
    deleteError,
    requestDelete,
    cancelDelete,
    confirmDelete,
  };
}
