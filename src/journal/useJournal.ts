import { useJournalDiscard } from './useJournalDiscard';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { dayKey, fromKey } from '../dates';
import type { Entry, EntryWithPhotos } from '../store';
import { useTodayDate } from '../useTodayDate';
import { emptyPhotos, photoSummary, type EntryPhoto } from './entryPhotos';
import { saveJournalEdit } from './saveJournalEdit';
import { confirmJournalConflict, showSaveAlerts } from './journalSaveAlerts';
import { useJournalEditor } from './useJournalEditor';
import {
  initialEdit,
  withEditingEntry,
  type EditorState,
  type JournalEdit,
} from './journalEditor';
import { useJournalEntry } from './useJournalEntry';

const emptyEntries: Entry[] = [];

export function useJournal(openDate?: string) {
  const { loadEntriesInRange, loadEntry, loadVersion, saveEntry, deleteEntry } =
    useJournalEntry();

  const [state, editor] = useJournalEditor<EditorState>({
    date: '',
  });
  const { request, dialog: discardDialog } = useJournalDiscard(editor.read);
  const [original, setOriginal] = useState<EntryWithPhotos | null>(null);
  const editing = state.content ? state.date : undefined;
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

  const leaveEdit = useCallback(
    (next?: () => void) => {
      if (working.current) return;
      request(original, () => {
        editor.finish();
        setOriginal(null);
        next?.();
      });
    },
    [editor, request, original],
  );

  function edit(entry: Entry) {
    leaveEdit(async () => {
      working.current = true;
      setBusy(true);
      try {
        const source = await loadEntry(entry.date);
        if (!source) {
          Alert.alert('저장된 일기가 삭제됐어요.');
          setReload((value) => value + 1);
          return;
        }
        setOriginal(source);
        editor.set({
          date: entry.date,
          content: initialEdit(source),
        });
      } catch {
        Alert.alert('일기를 불러오지 못했어요. 다시 시도해 주세요.');
      } finally {
        working.current = false;
        setBusy(false);
      }
    });
  }

  function cancelEdit() {
    leaveEdit();
  }

  const goToMonth = useCallback(
    (targetYear: number, targetIndex: number) => {
      if (working.current || (targetYear === year && targetIndex === index))
        return;
      const target = new Date(targetYear, targetIndex, 1);
      leaveEdit(() => {
        setLoading(true);
        setError(false);
        setBrowsedMonth(
          dayKey(target).slice(0, 7) === today.slice(0, 7) ? undefined : target,
        );
      });
    },
    [year, index, today, leaveEdit],
  );
  const move = useCallback(
    (delta: number) => goToMonth(year, index + delta),
    [goToMonth, year, index],
  );

  function applySavedEntry(entry: Entry) {
    writeVersion.current += 1;
    setEntries((rows) =>
      withEditingEntry(
        rows.filter((row) => row.date !== entry.date),
        entry,
      ),
    );
  }

  async function update(entry: Entry) {
    const { content } = state;
    if (!content || state.date !== entry.date) return;
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      const complete = editor.trackSave(content);
      const result = await saveJournalEdit({
        date: entry.date,
        saveEntry,
        conflict: {
          loadVersion,
          confirm: confirmJournalConflict,
          read: editor.read,
        },
        content,
      });
      const updated = showSaveAlerts(result, {
        failure: '일기를 저장하지 못했어요.',
      });
      if (!updated) return;
      const { photos, ...saved } = updated;

      applySavedEntry({ ...entry, ...saved, ...photoSummary(photos) });
      if (complete(updated.updatedAt) === 'unchanged') {
        editor.finish();
        setOriginal(null);
      } else setOriginal(updated);
    } catch {
      Alert.alert('일기를 저장하지 못했어요.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function create(
    date: string,
    content: JournalEdit,
    read: () => EditorState,
  ) {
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
      const result = await saveJournalEdit({
        date,
        saveEntry,
        content,
        conflict: { loadVersion, confirm: confirmJournalConflict, read },
      });
      const created = showSaveAlerts(result, {
        failure: '일기를 저장하지 못했어요. 다시 시도해 주세요.',
        conflict:
          content.originalVersion === null
            ? '이미 이 날짜에 쓴 일기가 있어요.'
            : undefined,
      });
      if (!created) return undefined;
      applySavedEntry({
        date,
        body: created.body,
        ...photoSummary(created.photos),
        updatedAt: created.updatedAt,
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
    entries:
      loadedMonthKey === monthKey
        ? withEditingEntry(entries, editing ? original : null)
        : emptyEntries,
    canCreate: loadedMonthKey === monthKey && !loading && !error,
    loading: loadedMonthKey !== monthKey && loading,
    error,
    editing,
    cancelEdit,
    discardDialog,
    body: state.content?.body ?? '',
    changeBody: (body: string) => editor.change(state.date, { body }),
    editPhotos: state.content?.photos ?? emptyPhotos,
    changePhotos: (photos: EntryPhoto[]) =>
      editor.change(state.date, { photos }),
    busy,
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
